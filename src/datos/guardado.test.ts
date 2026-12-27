import 'fake-indexeddb/auto';
import { beforeAll, expect, it } from 'vitest';
import { gimnasios } from './semilla';
import { cambiarGimnasio, cargarMemoria, cargarPlan, cargarSesion, crearSesion, guardarCambios, saltarDia } from './consultas';
import { db } from './db';
import { reducir, type Accion } from '../motor/sesion';
import { posicionActual } from '../motor/plan';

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
