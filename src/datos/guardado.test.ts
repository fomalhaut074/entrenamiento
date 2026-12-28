import 'fake-indexeddb/auto';
import { beforeAll, expect, it } from 'vitest';
import { gimnasios, recetaReparto } from './semilla';
import { cambiarGimnasio, cambioPorDeshacer, cargarMemoria, cargarPlan, cargarSesion, crearSesion, deshacerPlan, guardarCambios, guardarPlan, saltarDia } from './consultas';
import { db } from './db';
import { reducir, type Accion } from '../motor/sesion';
import { ejerciciosDelDia, posicionActual, seriesDe } from '../motor/plan';
import { generarCSV } from '../motor/csv';
import { cambiarReparto, mover } from '../motor/planear';

beforeAll(() => db.open());

const guardar = (id: string, ahora: number): Accion =>
  ({ tipo: 'guardar', id, ahora, pesoCorporal: null });

it('lo que se guarda se recupera igual al volver a abrir', async () => {
  const [bloque] = await cargarPlan();
  const id = await crearSesion({ bloque, semana: 1, dia: 'A', equipo: gimnasios[0], gimnasio: 'Mi gimnasio', sinSubida: false });
  let s = (await cargarSesion(id))!;
  const pasos: Accion[] = [
    { tipo: 'borrador', cambio: { peso: 70, rir: 2 } }, guardar('s1', 1000), { tipo: 'siguiente', ahora: 2000 },
    { tipo: 'borrador', cambio: { reps: 8, rir: 2 } }, guardar('s2', 3000), { tipo: 'deshacer' }
  ];
  for (const a of pasos) {
    const r = reducir(s, a);
    await guardarCambios(s, r);
    s = r;
  }
  expect(await cargarSesion(id)).toEqual(s);
  await expect(crearSesion({ bloque, semana: 1, dia: 'B', equipo: gimnasios[0], gimnasio: '', sinSubida: false })).rejects.toThrow('abierta');
  const r = reducir(s, { tipo: 'cerrar', ahora: 9000 });
  await guardarCambios(s, r);
  const m = await cargarMemoria();
  expect(m.historial.get('press-banca')).toMatchObject({ antes: '70 × 5' });
  await saltarDia(bloque, 1, 'B', 12);
  expect(posicionActual(await cargarPlan(), await db.sesiones.toArray())?.pendientes).toEqual(['C']);
});

it('cambiar el gimnasio guarda y también ajusta la sesión abierta', async () => {
  const [bloque] = await cargarPlan();
  const id = await crearSesion({ bloque, semana: 1, dia: 'C', equipo: gimnasios[0], gimnasio: 'Mi gimnasio', gimnasioId: 'principal', sinSubida: false });
  await cambiarGimnasio('principal', (g) => ({ saltos: { ...g.saltos, mancuerna: 2.5 } }));
  await cambiarGimnasio('principal', (g) => ({ saltos: { ...g.saltos, polea: 5 }, equipos: g.equipos.filter((e) => e !== 'cadena') }));
  expect((await db.gimnasios.get('principal'))!.saltos).toMatchObject({ mancuerna: 2.5, polea: 5 });
  const s = (await cargarSesion(id))!;
  expect(s.sesion.equipo.saltos).toMatchObject({ mancuerna: 2.5, polea: 5 });
  expect(s.sesion.equipo.equipos).not.toContain('cadena');
  expect(s.ejercicios.find((e) => e.hecho.id === 'jalon-supino')!.objetivos[0].peso).toBe(5);
  // Otro gimnasio no toca la sesión.
  await cambiarGimnasio('otro', (g) => ({ saltos: { ...g.saltos, polea: 10 } }));
  expect((await cargarSesion(id))!.sesion.equipo.saltos.polea).toBe(5);
});

it('"el resto del bloque" pasa al plan al cerrar la sesión y se puede deshacer', async () => {
  await db.sesiones.clear(); await db.ejerciciosSesion.clear(); await db.series.clear();
  const plan = await cargarPlan();
  const id = await crearSesion({ bloque: plan[0], semana: 1, dia: 'A', equipo: gimnasios[0], gimnasio: '', sinSubida: false });
  let s = (await cargarSesion(id))!;
  const hip = s.ejercicios.find((e) => e.planeadoId === 'hip-thrust')!.id, banca = s.ejercicios.find((e) => e.hecho.id === 'press-banca')!.id;
  const hacer = async (a: Accion) => { const r = reducir(s, a); await guardarCambios(s, r); s = r; };
  await hacer({ tipo: 'ir', ejId: hip, ahora: 1 });
  await hacer({ tipo: 'fijarSeries', ejId: hip, n: 3 }); await hacer({ tipo: 'resto', ejId: hip, resto: true });
  for (let k = 0; k < 3; k++) { await hacer({ tipo: 'borrador', cambio: { rir: 2 } }); await hacer(guardar(`h${k}`, 10 + k)); await hacer({ tipo: 'ir', ejId: hip, ahora: 20 + k }); if (k === 2) await hacer({ tipo: 'cortar', ejId: hip, ahora: 30, avanzar: false }); }
  // Recortar quita la marca; elegirla otra vez al cerrar la recupera.
  expect(s.ejercicios.find((e) => e.id === hip)!.resto).toBe(false);
  await hacer({ tipo: 'resto', ejId: hip, resto: true });
  // Una marca sin series hechas no cambia nada.
  await hacer({ tipo: 'resto', ejId: banca, resto: true });
  expect(await cargarPlan()).toEqual(plan);
  await hacer({ tipo: 'cerrar', ahora: 9000 });
  const nuevo = await cargarPlan();
  const de = (p: typeof plan, semana: number) => seriesDe(ejerciciosDelDia(p[0], 'A', semana).find((e) => e.ejercicioId === 'hip-thrust')!, p[0], semana);
  expect([1, 2, 7, 8].map((w) => de(nuevo, w))).toEqual([1, 3, 3, 1]);
  expect(nuevo.slice(1)).toEqual(plan.slice(1));
  expect((await cambioPorDeshacer())!.descripcion).toBe('Series de hip thrust, día A');
  await deshacerPlan();
  expect(await cargarPlan()).toEqual(plan);
  expect((await db.sesiones.get(id))!.estado).toBe('cerrada');
});

it('no guarda un plan hecho sobre una versión vieja, y no deshace después de entrenar', async () => {
  const plan = await cargarPlan();
  const otro = mover(plan, 'bloque-5', 1, []);
  await guardarPlan(plan, otro, 'Mover');
  expect((await cargarPlan()).map((b) => b.id)).toEqual(otro.map((b) => b.id));
  await expect(guardarPlan(plan, plan, 'Viejo')).rejects.toThrow('otra ventana');
  await new Promise((r) => setTimeout(r, 5));
  await saltarDia(otro[0], 1, 'B', 12);
  expect(await cambioPorDeshacer()).toBeNull();
  await deshacerPlan();
  expect((await cargarPlan())[4].id).toBe(otro[4].id);
});

it('cambiar de reparto se guarda, se puede deshacer y la sesión recuerda cuál era', async () => {
  await db.sesiones.clear(); await db.ejerciciosSesion.clear(); await db.series.clear();
  const plan = await cargarPlan(), i = plan.findIndex((b) => b.id === 'bloque-1');
  const con = (p: typeof plan, b: (typeof plan)[number]) => p.map((x) => (x.id === b.id ? b : x));
  const torso = con(plan, cambiarReparto(plan[i], 'torso-pierna', [], recetaReparto('bloque-1', 'torso-pierna')));
  await guardarPlan(plan, torso, 'Reparto');
  expect(await cargarPlan()).toEqual(torso);
  await deshacerPlan();
  expect(await cargarPlan()).toEqual(plan);
  await guardarPlan(plan, torso, 'Reparto');
  await new Promise((r) => setTimeout(r, 5));
  const id = await crearSesion({ bloque: (await cargarPlan())[i], semana: 1, dia: 'B', equipo: gimnasios[0], gimnasio: '', sinSubida: false });
  const s = (await cargarSesion(id))!;
  expect([s.sesion.reparto, s.ejercicios[0].hecho.id, s.ejercicios.length]).toEqual(['torso-pierna', 'sentadilla', 6]);
  await guardarCambios(s, reducir(s, { tipo: 'cerrar', ahora: Date.now() }));
  // De regreso: ya no se puede deshacer, pero el full body sigue guardado y vale desde la semana 2.
  const antes = await cargarPlan(), sesiones = await db.sesiones.toArray();
  await guardarPlan(antes, con(antes, cambiarReparto(antes[i], 'full-body', sesiones)), 'Reparto');
  const b = (await cargarPlan())[i];
  expect([1, 2].map((w) => ejerciciosDelDia(b, 'B', w))).toEqual([ejerciciosDelDia(torso[i], 'B', 1), ejerciciosDelDia(plan[i], 'B', 2)]);
  expect((await db.sesiones.get(id))!.reparto).toBe('torso-pierna');
  const { sesiones: csv } = generarCSV({ sesiones: [(await cargarSesion(id))!], estados: [], medidas: [] });
  expect(csv.trim().split('\r\n').map((l) => l.split(',').at(-1))).toEqual(['reparto', 'Torso/pierna/full body']);
});
