import { describe, expect, it } from 'vitest';
import { bloques, ejercicios, gimnasios, equipos, prioridades, sesionesPlaneadas, agregarVariantes } from '../datos/semilla';
import { itemLibre, memoriaDe, objetivosPara, prepararEjercicios, type Memoria } from '../datos/consultas';
import { COLUMNAS, generarCSV } from './csv';
import { pesosPosibles } from './discos';
import { empezar, estadoEj, hechas, navInicial, reducir, sugerencia, type Accion } from './sesion';
import { sepuede } from './sustitutos';
import type { BloqueCompleto, EstadoSesion, Nivel } from './tipos';
import { comoPlan, variantesDe } from './variantes';

const ej = (id: string) => ejercicios.find((e) => e.id === id)!;
const plan: BloqueCompleto[] = bloques.map((b) => ({
  ...b, dias: sesionesPlaneadas.filter((d) => d.bloqueId === b.id),
  prioridades: Object.fromEntries(prioridades.filter((p) => p.bloqueId === b.id).map((p) => [p.musculo, p.nivel])) as Record<string, Nivel>
}));
const gym = gimnasios[0], todo = { ...gym, equipos: equipos.map((e) => e.id) };
const vacia: Memoria = memoriaDe([], {}, []);
let reloj = new Date('2027-01-04T18:00:00').getTime(), n = 0;
function sesion(dia: string, m = vacia, bloque = plan[0], equipo = todo, semana = 2): EstadoSesion {
  const id = `s${++n}`; reloj += 86400000;
  const filas = prepararEjercicios({ bloque, semana, dia, equipo, catalogo: ejercicios, memoria: m, sinSubida: false, sesionId: id });
  return empezar({ sesion: { id, estado: 'abierta', bloqueId: bloque.id, bloque: bloque.nombre, semana, dia, fase: 'normal', gimnasio: '', equipo, inicio: reloj, fin: null, seriesPlaneadas: 0, pesadez: null, nota: '', respaldada: false, nav: navInicial }, ejercicios: filas, series: [] }, reloj);
}
const correr = (s: EstadoSesion, ...a: Accion[]) => a.reduce(reducir, s);
const fila = (s: EstadoSesion, planeado: string) => s.ejercicios.find((e) => e.planeadoId === planeado)!;
const aqui = (s: EstadoSesion) => s.ejercicios.find((e) => e.id === s.sesion.nav.ejId)!;
const ir = (s: EstadoSesion, planeado: string) => correr(s, { tipo: 'ir', ejId: fila(s, planeado).id, ahora: reloj });
const guardar = (peso: number, reps: number, rir = 2): Accion[] => [{ tipo: 'borrador', cambio: { peso, reps, rir } }, { tipo: 'guardar', id: `x${++n}`, ahora: (reloj += 60000), pesoCorporal: 75 }];
const cambiar = (s: EstadoSesion, a: string): EstadoSesion => {
  const e = aqui(s);
  return correr(s, { tipo: 'sustituir', ejId: e.id, nuevoId: `n${++n}`, ejercicio: ej(a), ...objetivosPara(ej(a), itemLibre(ej(a)), 3, plan[0], 2, s.sesion.equipo, vacia), motivo: '', ahora: reloj, familia: ej(e.planeadoId!).familia });
};
const cerrar = (s: EstadoSesion) => correr(s, { tipo: 'cerrar', ahora: (reloj += 1000) });

describe('catálogo', () => {
  it('cada familia trabaja lo mismo y no repite etiqueta', () => {
    const familias = Map.groupBy(ejercicios.filter((e) => e.familia), (e) => e.familia!);
    for (const [f, l] of familias) {
      expect(l.length, f).toBeGreaterThan(1);
      expect(new Set(l.map((e) => e.variante)).size, f).toBe(l.length);
      expect(new Set(l.map((e) => JSON.stringify([e.musculo, e.indirectos, e.medida, e.basico]))).size, f).toBe(1);
    }
    for (const e of ejercicios) for (const q of e.equipo) expect(equipos.some((x) => x.id === q), `${e.id}: ${q}`).toBe(true);
  });
  it('press banca y sentadilla no tienen opciones, y Smith solo sale en shrugs', () => {
    expect(ej('press-banca').familia).toBeUndefined();
    expect(ej('sentadilla').familia).toBeUndefined();
    expect(ejercicios.filter((e) => e.equipo.includes('smith')).map((e) => e.familia)).toEqual(['shrugs']);
  });
  it('las máquinas nuevas llegan apagadas, menos la de hip thrust', () => {
    const ver = (id: string, eq = gym.equipos) => variantesDe(ej(id), ejercicios, eq).map((e) => e.variante);
    expect(ver('press-militar')).toEqual(['Barra', 'Mancuernas']);
    expect(ver('hip-thrust')).toEqual(['Barra', 'Máquina']);
    expect(ver('press-militar', todo.equipos)).toEqual(['Barra', 'Mancuernas', 'Máquina']);
    expect(ver('shrugs', todo.equipos)).toEqual(['Barra', 'Mancuernas', 'Smith']);
    expect(ver('elevaciones-laterales', todo.equipos)).toEqual(['Mancuernas', 'Máquina', 'Polea']);
  });
});

describe('con cuál empieza', () => {
  const hecho = (s: EstadoSesion, p: string) => fila(s, p).hecho.id;
  it('hip thrust en máquina; sin máquina, con barra; sin nada, otro ejercicio', () => {
    expect(hecho(sesion('A'), 'hip-thrust')).toBe('hip-thrust-maquina');
    const sin = (...q: string[]) => ({ ...gym, equipos: gym.equipos.filter((x) => !q.includes(x)) });
    expect(hecho(sesion('A', vacia, plan[0], sin('maq-hip-thrust')), 'hip-thrust')).toBe('hip-thrust');
    const s = sesion('A', vacia, plan[0], sin('maq-hip-thrust', 'rack'));
    expect([hecho(s, 'hip-thrust'), fila(s, 'hip-thrust').motivo]).toEqual(['hip-thrust-una-pierna', 'Falta equipo']);
  });
  it('recuerda la última que usaste, pero no las sesiones de antes de que se pudiera elegir', () => {
    let s = cambiar(ir(sesion('C'), 'press-militar'), 'press-militar-mancuernas');
    s = cerrar(correr(s, ...guardar(18, 8)));
    const m = memoriaDe([s], {}, []);
    expect(hecho(sesion('C', m), 'press-militar')).toBe('press-militar-mancuernas');
    const { familia: _, variante: __, ...viejo } = ej('hip-thrust');
    let v = sesion('A'); v = ir({ ...v, ejercicios: v.ejercicios.map((e) => (e.planeadoId === 'hip-thrust' ? { ...e, hecho: viejo, planeadoFamilia: undefined } : e)) }, 'hip-thrust');
    v = cerrar(correr(v, ...guardar(60, 8)));
    expect(hecho(sesion('A', memoriaDe([v], {}, [])), 'hip-thrust')).toBe('hip-thrust-maquina');
  });
  it('en el día con dos elevaciones laterales nunca salen iguales', () => {
    for (const [uno, dos] of [['elevacion-lateral-polea', 'elevacion-lateral-maquina'], ['elevacion-lateral-maquina', 'elevacion-lateral-maquina']]) {
      const m: Memoria = { ...vacia, usadas: new Map([['elevaciones-laterales', [uno]], ['elevacion-lateral-polea', [dos]]]) };
      for (const b of [plan[1], plan[7]]) {
        const s = sesion('B', m, b);
        expect(hecho(s, 'elevaciones-laterales')).not.toBe(hecho(s, 'elevacion-lateral-polea'));
      }
    }
  });
  it('ningún día del año repite ejercicio, tenga lo que tenga el gimnasio', () => {
    for (const eq of [gym, todo]) for (const b of plan) for (const d of b.dias) {
      const ids = sesion(d.dia, vacia, b, eq).ejercicios.map((e) => e.hecho);
      expect(new Set(ids.map((e) => e.id)).size).toBe(ids.length);
      expect(ids.every((e) => sepuede(e, eq.equipos))).toBe(true);
    }
  });
});

describe('cambiar durante la sesión', () => {
  it('cuenta como el ejercicio del plan en el estado y en los CSV', () => {
    let s = cambiar(ir(sesion('C'), 'press-militar'), 'press-militar-mancuernas');
    for (let k = 0; k < 3; k++) s = correr(s, ...guardar(18, 8), { tipo: 'ir', ejId: fila(s, 'press-militar').id, ahora: reloj });
    s = correr(s, { tipo: 'cortar', ejId: fila(s, 'press-militar').id, ahora: reloj, avanzar: false });
    expect(estadoEj(s, fila(s, 'press-militar'))).toBe('completo');
    const csv = generarCSV({ sesiones: [cerrar(s)], estados: [], medidas: [] });
    expect(csv.ejercicios_sesion).toContain(',press-militar,press-militar-mancuernas,3,3,completo,');
    const f = csv.series.trim().split('\r\n')[1].split(',');
    expect([f[COLUMNAS.series.indexOf('origen')], f[COLUMNAS.series.indexOf('ejercicio')]]).toEqual(['plan', 'Press militar con mancuernas']);
  });
  it('a la mitad conserva lo hecho, y al regresar se vuelve a juntar', () => {
    let s = correr(ir(sesion('C'), 'press-militar'), ...guardar(40, 8), { tipo: 'siguiente', ahora: reloj });
    s = ir(s, 'press-militar');
    const total = s.ejercicios.length;
    s = cambiar(s, 'press-militar-mancuernas');
    const partes = s.ejercicios.filter((e) => e.planeadoId === 'press-militar');
    expect(partes.map((e) => [e.hecho.id, e.seriesPlan, e.seriesHoy, hechas(s, e.id)])).toEqual([['press-militar', 1, 1, 1], ['press-militar-mancuernas', 2, 2, 0]]);
    expect(partes.every((e) => comoPlan(e) && !!e.partido)).toBe(true);
    expect(aqui(s).hecho.id).toBe('press-militar-mancuernas');
    const r = cambiar(s, 'press-militar');
    expect(r.ejercicios).toHaveLength(total);
    expect([aqui(r).hecho.id, aqui(r).seriesHoy, aqui(r).seriesPlan, hechas(r, aqui(r).id), aqui(r).partido]).toEqual(['press-militar', 3, 3, 1, undefined]);
  });
  it('una sesión abierta antes de actualizar también deja cambiar a la mitad', () => {
    const { familia: _, variante: __, ...viejo } = ej('press-militar');
    let s = ir(sesion('C'), 'press-militar');
    s = { ...s, ejercicios: s.ejercicios.map((e) => (e.planeadoId === 'press-militar' ? { ...e, hecho: viejo, planeadoFamilia: undefined } : e)) };
    expect(variantesDe(viejo, ejercicios, todo.equipos)).toHaveLength(3);
    s = correr(s, ...guardar(40, 8), { tipo: 'siguiente', ahora: reloj });
    s = cambiar(ir(s, 'press-militar'), 'press-militar-mancuernas');
    expect(s.ejercicios.filter((e) => e.planeadoId === 'press-militar').map((e) => [comoPlan(e), e.dividido, !!e.partido])).toEqual([[true, false, true], [true, false, true]]);
  });
  it('corregir una sesión pasada cambia también sus series', () => {
    const s = cerrar(correr(ir(sesion('C'), 'press-militar'), ...guardar(40, 8)));
    const r = correr({ ...s, sesion: { ...s.sesion, respaldada: true } }, { tipo: 'corregirVariante', ejId: fila(s, 'press-militar').id, ejercicio: ej('press-militar-mancuernas'), familia: 'press-militar' });
    expect(r.series.map((x) => x.ejercicioId)).toEqual(['press-militar-mancuernas']);
    expect(r.sesion.respaldada).toBe(false);
    const m = memoriaDe([r], {}, []);
    expect([...m.historial.keys()]).toEqual(['press-militar-mancuernas']);
    expect(m.usadas.get('press-militar')).toEqual(['press-militar-mancuernas']);
  });
});

describe('peso escrito', () => {
  const con = (peso: number, reps: number, rir = 3) => {
    let s = ir(sesion('C'), 'press-militar');
    for (let k = 0; k < 3; k++) s = correr(ir(s, 'press-militar'), ...guardar(peso, reps, rir));
    return cerrar(s);
  };
  const siguiente = (s: EstadoSesion, equipo = todo) => fila(sesion('C', memoriaDe([s], {}, []), plan[0], equipo), 'press-militar').objetivos[0];
  it('se guarda exacto, sigue en la serie siguiente y se repite la próxima vez', () => {
    const s = correr(ir(sesion('C'), 'press-militar'), ...guardar(41.3, 8), { tipo: 'siguiente', ahora: reloj });
    expect(s.series[0]).toMatchObject({ carga: 41.3, escrito: true });
    expect(sugerencia(s, fila(s, 'press-militar').id).peso).toBe(41.3);
    expect(siguiente(con(41.3, 8)).peso).toBe(41.3);
  });
  it('un peso de los botones no se marca y se sigue ajustando a los discos que haya', () => {
    const uno = { ...todo, discos: [...todo.discos, { kg: 1, pares: 1 }] };
    const s = correr(ir(sesion('C', vacia, plan[0], uno), 'press-militar'), ...guardar(42, 8));
    expect(s.series[0].escrito).toBeUndefined();
    expect(siguiente(cerrar(s)).peso).toBe(40);
  });
  it('al llenar el rango sube al siguiente que se note', () => {
    expect(siguiente(con(48.4, 10)).peso).toBe(50);
    expect(siguiente(con(59.9, 10)).peso).toBe(62.5);
  });
  it('en descarga sí baja 10 % y se redondea', () => {
    const m = memoriaDe([con(41.3, 8)], {}, []);
    expect(fila(sesion('C', m, plan[0], todo, 8), 'press-militar').objetivos[0].peso).toBe(35);
  });
  it('cambiar los discos no mueve lo que escribiste', () => {
    let s = correr(ir(sesion('C'), 'press-militar'), { tipo: 'borrador', cambio: { peso: 41.3 } });
    s = correr(s, { tipo: 'equipo', cambio: { discos: [{ kg: 20, pares: 2 }] } });
    expect(aqui(s).hecho.id).toBe('press-militar');
    expect(sugerencia(s, aqui(s).id).peso).toBe(41.3);
  });
  it('corregir los kilos en el resumen pone o quita la marca', () => {
    let s = con(41.3, 8);
    s = correr(s, { tipo: 'editarSerie', id: s.series[0].id, cambio: { carga: 40 } }, { tipo: 'editarSerie', id: s.series[1].id, cambio: { carga: 40.7 } });
    expect(s.series.slice(0, 2).map((x) => [x.carga, !!x.escrito])).toEqual([[40, false], [40.7, true]]);
    expect(pesosPosibles('barra', todo)).toContain(40);
  });
});

it('el catálogo viejo recibe las variantes sin perder lo corregido ni los ejercicios propios', () => {
  const viejos = ejercicios.filter((e) => !agregadas.includes(e.id)).map(({ familia: _, variante: __, primera: ___, ...e }) => (e.id === 'press-militar' ? { ...e, nombre: 'Press de pie' } : e));
  const mio = { ...ej('curl-mancuernas'), id: 'propio-1', nombre: 'curl con mancuernas ', familia: undefined, variante: undefined, propio: true };
  const r = agregarVariantes([...viejos, mio]);
  expect(r.find((e) => e.id === 'press-militar')).toMatchObject({ nombre: 'Press de pie', familia: 'press-militar', variante: 'Barra' });
  expect(r.find((e) => e.id === 'propio-1')).toMatchObject({ propio: true, familia: 'curl', variante: 'Mancuernas' });
  expect(r.some((e) => e.id === 'curl-mancuernas')).toBe(false);
  expect(r.some((e) => e.id === 'shrugs-smith')).toBe(true);
  expect(r.some((e) => e.id === 'press-banca')).toBe(false);
});
const agregadas = ['press-militar-mancuernas', 'press-militar-maquina', 'press-inclinado-barra', 'press-inclinado-maquina', 'remo-apoyo-barra', 'remo-apoyo-maquina', 'peso-muerto-rumano-mancuernas',
  'hip-thrust-maquina', 'shrugs-smith', 'elevacion-lateral-maquina', 'curl-mancuernas', 'curl-predicador-mancuerna', 'aperturas-maquina', 'pajaros-maquina'];
