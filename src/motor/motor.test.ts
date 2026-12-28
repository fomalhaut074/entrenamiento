import { describe, expect, it } from 'vitest';
import { bloques, discos, ejercicios, gimnasios, prioridades, sesionesPlaneadas, inicioPlan, leerEjercicio } from '../datos/semilla';
import { itemLibre, objetivosPara, prepararEjercicios, type Memoria } from '../datos/consultas';
import { COLUMNAS, generarCSV } from './csv';
import { bajar, discosPorLado, pesosPosibles, subir } from './discos';
import { calcularObjetivos, unRM } from './objetivos';
import { faseDe, fechasEstimadas, posicionActual, seriesDe, seriesDelDia } from './plan';
import { empezar, estadoEj, faltan, hechas, navInicial, reducir, restante, siguienteEj, sugerencia, type Accion } from './sesion';
import { volumenSemana } from './semana';
import { proponerSustitutos } from './sustitutos';
import type { BloqueCompleto, EstadoSesion, Nivel, Serie, Sesion } from './tipos';
import { excesos, juntar, volumenDe } from './volumen';

const ej = (id: string) => ejercicios.find((e) => e.id === id)!;
const catalogo = new Map(ejercicios.map((e) => [e.id, e]));
const plan: BloqueCompleto[] = bloques.map((b) => ({
  ...b, dias: sesionesPlaneadas.filter((d) => d.bloqueId === b.id),
  prioridades: Object.fromEntries(prioridades.filter((p) => p.bloqueId === b.id).map((p) => [p.musculo, p.nivel])) as Record<string, Nivel>
}));
const gym = gimnasios[0];
const con = (...kg: number[]) => ({ ...gym, discos: discos.filter((d) => kg.includes(d.kg)) });
const memoria: Memoria = { historial: new Map(), marcas: { 'press-banca': { peso: 80, reps: 5 }, sentadilla: { peso: 100, reps: 5 }, 'hip-thrust': { peso: 100, reps: 8 } }, pesoCorporal: 75, usadas: new Map() };

describe('volumen fraccionario', () => {
  it('4 de curl y 3 de remo dan 5.5 de bíceps', () => {
    expect(volumenDe([{ ejercicio: ej('curl-barra-z'), series: 4 }, { ejercicio: ej('remo-apoyo'), series: 3 }])['bíceps']).toBe(5.5);
  });
  it('avisa si un músculo pasa de 11 en una sesión', () => {
    expect(excesos({ pecho: 11, hombros: 11.5 })).toEqual(['hombros']);
  });
  it('los nueve bloques dan las series por músculo que escribiste, al inicio y al final', () => {
    for (const b of plan) {
      const total = (cual: 'seriesInicio' | 'seriesFin') => b.dias.map((d) =>
        volumenDe(d.ejercicios.map((e) => ({ ejercicio: ej(e.ejercicioId), series: e[cual] })))).reduce(juntar);
      const i = total('seriesInicio'), f = total('seriesFin');
      expect(Object.keys(i).sort()).toEqual(Object.keys(b.metas).sort());
      for (const [m, [a, z]] of Object.entries(b.metas)) expect([b.nombre, m, i[m], f[m]]).toEqual([b.nombre, m, a, z]);
    }
  });
});

describe('discos', () => {
  it('sin discos de 1 kg y con 1.25, el salto es de 2.5 kg', () => {
    const p = pesosPosibles('barra', gym);
    expect(p[0]).toBe(20);
    expect(subir(60, p)).toBe(62.5);
    expect(bajar(60, p)).toBe(57.5);
    for (let i = 1; p[i] <= 140; i++) expect(p[i] - p[i - 1]).toBe(2.5);
  });
  it('con los dos discos chicos, el salto mínimo es de 0.5 kg cuando se puede armar', () => {
    const p = pesosPosibles('barra', con(20, 15, 10, 5, 2.5, 1.25, 1));
    expect(Math.min(...p.slice(1).map((x, i) => x - p[i]))).toBe(0.5);
    expect(subir(60, p)).toBe(62);
    expect(subir(62, p)).toBe(62.5);
    expect(p).not.toContain(60.5);
  });
  it('dice qué discos van por lado', () => {
    expect(discosPorLado(67.5, 'barra', gym)).toEqual([20, 2.5, 1.25]);
    expect(discosPorLado(20, 'barra', gym)).toEqual([]);
    expect(discosPorLado(61, 'barra', gym)).toBeNull();
    expect(discosPorLado(30, 'barraz', gym)).toBeNull();
  });
  it('mancuernas de 2 en 2 y lastre solo con cadena', () => {
    expect(subir(24, pesosPosibles('mancuerna', gym))).toBe(26);
    expect(pesosPosibles('lastre', { ...gym, equipos: [] })).toEqual([0]);
  });
});

describe('plan', () => {
  it('lee rangos con serie pesada y con metros', () => {
    expect(leerEjercicio('Press banca 3×3–5 y 5–6')).toMatchObject({ seriesInicio: 3, pesada: [3, 5], repsMin: 5, repsMax: 6 });
    expect(leerEjercicio('Farmer carries 2×30–40 m')).toMatchObject({ repsMin: 30, repsMax: 40, pesada: null });
  });
  it('semana 1 con dos tercios, subida en la 5 y descarga en la 8', () => {
    const b = plan[0], curl = b.dias[0].ejercicios[3];
    expect([1, 2, 4, 5, 7, 8].map((s) => seriesDe(curl, b, s))).toEqual([2, 3, 3, 4, 4, 2]);
    expect(seriesDe(curl, b, 5, true)).toBe(3);
    expect(seriesDelDia(b, 'A', 1)).toBe(12);
    expect(seriesDelDia(b, 'A', 2)).toBe(18);
    // De 3 a 5 sube de una en una.
    expect([4, 5, 6, 7].map((s) => seriesDe(plan[1].dias[0].ejercicios[1], plan[1], s))).toEqual([3, 4, 5, 5]);
    expect(faseDe(plan[3], 2)).toBe('normal');
    expect(faseDe(plan[2], 6)).toBe('descarga');
  });
  it('la semana avanza por sesiones hechas, no por calendario', () => {
    const s = (dia: string, semana: number, f: string, estado: Sesion['estado'] = 'cerrada') =>
      ({ id: dia + semana, bloqueId: 'bloque-1', dia, semana, estado, inicio: new Date(f + 'T18:00:00').getTime() });
    expect(posicionActual(plan, [])).toMatchObject({ semana: 1, pendientes: ['A', 'B', 'C'] });
    const x = [s('B', 1, '2026-12-28'), s('A', 1, '2027-01-20', 'abierta')];
    expect(posicionActual(plan, x)).toMatchObject({ semana: 1, pendientes: ['A', 'C'] });
    const y = [s('A', 1, '2026-12-28'), s('B', 1, '2026-12-30', 'saltada'), s('C', 1, '2027-02-20')];
    expect(posicionActual(plan, y)).toMatchObject({ semana: 2, pendientes: ['A', 'B', 'C'] });
  });
  it('las fechas coinciden con el plan original y se recorren si te atrasas', () => {
    const f = fechasEstimadas(plan, [], '2026-12-27', inicioPlan);
    expect(f.map((x) => x.inicio)).toEqual(['2026-12-28', '2027-02-22', '2027-04-19', '2027-05-31', '2027-06-14', '2027-08-09', '2027-09-20', '2027-10-04', '2027-11-29']);
    expect(f.at(-1)!.fin).toBe('2027-12-26');
    const tarde = fechasEstimadas(plan, [{ id: 'a', bloqueId: 'bloque-1', dia: 'A', semana: 1, estado: 'cerrada', inicio: new Date('2027-01-04T18:00:00').getTime() }], '2027-01-05', inicioPlan);
    expect(tarde[1].inicio).toBe('2027-03-01');
  });
});

describe('pesos sugeridos', () => {
  const item = leerEjercicio('Press banca 4×3–5 y 6');
  const pesos = pesosPosibles('barra', gym);
  const serie = (carga: number, cantidad: number, rir: number, objetivo: Serie['objetivo']): Serie => ({
    id: '', sesionId: '', ejercicioSesionId: '', ejercicioId: '', creada: 0, carga, cantidad, rir, tipo: 'normal', objetivo, pesoCorporal: null,
    alternadoCon: '', descansoS: null, articulacion: '', dolor: null, nota: '', deUnaVez: false
  });
  const base = { bloque: plan[0], pesos, series: 3, historial: [] as Serie[][] };

  it('1RM solo con 8 repeticiones o menos y RIR de 3 o menos', () => {
    expect(unRM(90, 5, 0)).toBeCloseTo(105);
    expect(unRM(100, 10, 0)).toBeNull();
    expect(unRM(60, 5, 4)).toBeNull();
  });
  it('arranca con 80 % de tus marcas y 10 % menos después de la pesada', () => {
    const { objetivos } = calcularObjetivos(item, { ...base, ejercicio: ej('press-banca'), semana: 1, marca: { peso: 80, reps: 5 } });
    expect(objetivos.map((o) => [o.peso, o.reps, o.pesada])).toEqual([[60, 5, true], [52.5, 6, false], [52.5, 6, false]]);
  });
  it('la pesada de brazos baja de 5 a 4 y a 3 repeticiones', () => {
    const reps = [1, 3, 4, 6].map((semana) => calcularObjetivos(item, { ...base, ejercicio: ej('press-banca'), semana }).objetivos[0].reps);
    expect(reps).toEqual([5, 5, 4, 3]);
  });
  const sent = leerEjercicio('Sentadilla 3×8–10');
  const o = (rirMin: number) => ({ peso: 60, reps: 9, repsMin: 8, repsMax: 10, rirMin, rirMax: rirMin, pesada: false });
  it('sube el salto mínimo al llenar el rango con el RIR previsto', () => {
    const c = { ...base, ejercicio: ej('sentadilla'), semana: 2 };
    const llenas = [serie(60, 10, 3, o(3)), serie(60, 10, 3, o(3))];
    expect(calcularObjetivos(sent, { ...c, historial: [llenas] }).objetivos[0]).toMatchObject({ peso: 62.5, reps: 8 });
    expect(calcularObjetivos(sent, { ...c, historial: [[serie(60, 10, 3, o(3)), serie(60, 9, 3, o(3))]] }).objetivos[0]).toMatchObject({ peso: 60, reps: 10 });
    expect(calcularObjetivos(sent, { ...c, historial: [[serie(60, 10, 1, o(3))]] }).objetivos[0].peso).toBe(60);
  });
  it('si el salto pasa de 5 %, primero suma repeticiones', () => {
    const lat = leerEjercicio('Elevaciones laterales 2×12–15');
    const q = { peso: 8, reps: 15, repsMin: 12, repsMax: 15, rirMin: 2, rirMax: 2, pesada: false };
    const c = { ...base, pesos: pesosPosibles('mancuerna', gym), ejercicio: ej('elevaciones-laterales'), semana: 2 };
    expect(calcularObjetivos(lat, { ...c, historial: [[serie(8, 15, 2, q)]] }).objetivos[0]).toMatchObject({ peso: 8, reps: 16 });
    expect(calcularObjetivos(lat, { ...c, historial: [[serie(8, 17, 2, q)]] }).objetivos[0]).toMatchObject({ peso: 10, reps: 12 });
  });
  it('en descarga baja 10 %, sin serie pesada y con RIR 3 o más', () => {
    const { objetivos } = calcularObjetivos(sent, { ...base, series: 2, ejercicio: ej('sentadilla'), semana: 8, historial: [[serie(80, 10, 3, o(3))]] });
    expect(objetivos).toHaveLength(2);
    expect(objetivos[0]).toMatchObject({ peso: 70, rirMin: 3, pesada: false });
    expect(calcularObjetivos(item, { ...base, ejercicio: ej('press-banca'), semana: 8 }).objetivos.some((x) => x.pesada)).toBe(false);
  });
});

describe('equipo', () => {
  it('sin poleas, nada de lo que se propone las necesita', () => {
    const equipo = { ...gym, equipos: gym.equipos.filter((q) => q !== 'poleas') };
    for (const b of plan) for (const d of b.dias) {
      const filas = prepararEjercicios({ bloque: b, semana: 2, dia: d.dia, equipo, catalogo: ejercicios, memoria, sinSubida: false, sesionId: 's' });
      expect(filas.filter((f) => f.seriesHoy > 0).some((f) => f.hecho.equipo.includes('poleas'))).toBe(false);
      for (const f of filas) expect(f.hecho.musculo).toBe(ej(f.planeadoId!).musculo);
    }
    for (const e of ejercicios) expect(proponerSustitutos(e, ejercicios, equipo.equipos).some((x) => x.equipo.includes('poleas'))).toBe(false);
  });
  it('propone primero el mismo movimiento', () => {
    expect(proponerSustitutos(ej('remo-apoyo'), ejercicios, gym.equipos)[0].patron).toBe('remo');
    expect(proponerSustitutos(ej('hip-thrust'), ejercicios, gym.equipos)[0].id).toBe('hip-thrust-una-pierna');
  });
});

// ---- Sesión ----
let reloj = 0;
function nueva(semana = 2): EstadoSesion {
  reloj = new Date('2027-01-04T18:00:00').getTime();
  const ejercicios_ = prepararEjercicios({ bloque: plan[0], semana, dia: 'A', equipo: gym, catalogo: ejercicios, memoria, sinSubida: false, sesionId: 's1' });
  return empezar({
    sesion: {
      id: 's1', estado: 'abierta', bloqueId: 'bloque-1', bloque: 'Brazos', semana, dia: 'A', fase: 'normal', gimnasio: 'Mi gimnasio', equipo: gym,
      inicio: reloj, fin: null, seriesPlaneadas: ejercicios_.reduce((n, e) => n + e.seriesPlan, 0), pesadez: null, nota: '', respaldada: false, nav: navInicial
    }, ejercicios: ejercicios_, series: []
  }, reloj);
}
let n = 0;
const guardar = (): Accion => ({ tipo: 'guardar', id: `x${++n}`, ahora: (reloj += 60000), pesoCorporal: 75 });
const rir = (r = 2): Accion => ({ tipo: 'borrador', cambio: { rir: r } });
const sigue = (): Accion => ({ tipo: 'siguiente', ahora: (reloj += 120000) });
const correr = (s: EstadoSesion, ...a: Accion[]) => a.reduce(reducir, s);
const id = (s: EstadoSesion, e: string) => s.ejercicios.find((x) => x.hecho.id === e || x.planeadoId === e)!.id;
const ahoraEn = (s: EstadoSesion) => s.ejercicios.find((e) => e.id === s.sesion.nav.ejId)!.hecho.id;
function series(s: EstadoSesion, cuantas: number) {
  for (let i = 0; i < cuantas; i++) s = correr(s, rir(), guardar(), sigue());
  return s;
}

describe('sesión', () => {
  it('guarda, descansa 3.5 min tras la pesada y propone 10 % menos de lo que levantaste', () => {
    let s = nueva();
    s = correr(s, { tipo: 'borrador', cambio: { peso: 80 } }, rir(), guardar());
    expect(restante(s.sesion.nav, reloj)).toBe(210);
    expect(s.series[0]).toMatchObject({ carga: 80, cantidad: 5, descansoS: null });
    s = correr(s, sigue());
    expect(sugerencia(s, s.sesion.nav.ejId!)).toMatchObject({ peso: 70, reps: 6 });
    s = correr(s, rir(), guardar());
    expect(s.series[1].descansoS).toBe(120);
  });
  it('sin RIR no se guarda, y los datos opcionales sí quedan en la serie', () => {
    expect(correr(nueva(), guardar()).series).toHaveLength(0);
    const mas = { fallo: true, articulacion: 'Codo', dolor: 4, nota: 'Agarre' };
    expect(correr(nueva(), { tipo: 'borrador', cambio: { rir: 0, mas } }, guardar()).series[0])
      .toMatchObject({ rir: 0, tipo: 'fallo', articulacion: 'Codo', dolor: 4, nota: 'Agarre' });
  });
  it('un doble toque no guarda dos series', () => {
    expect(correr(nueva(), rir(), guardar(), guardar()).series).toHaveLength(1);
  });
  it('va a otro ejercicio y al regresar conserva peso y descanso', () => {
    let s = series(nueva(), 1);
    s = correr(s, { tipo: 'borrador', cambio: { peso: 65, reps: 7 } }, { tipo: 'ir', ejId: id(s, 'hip-thrust'), ahora: reloj });
    expect(ahoraEn(s)).toBe('hip-thrust-maquina');
    s = correr(s, rir(), guardar(), sigue());
    expect(ahoraEn(s)).toBe('press-banca');
    expect(sugerencia(s, s.sesion.nav.ejId!)).toMatchObject({ peso: 65, reps: 7 });
    // Desde el descanso: el reloj sigue corriendo al volver.
    s = correr(s, rir(), guardar());
    const fin = s.sesion.nav.descansoFin;
    s = correr(s, { tipo: 'ir', ejId: id(s, 'curl-barra-z'), ahora: reloj + 10000 }, { tipo: 'volver', ahora: reloj + 20000 });
    expect(s.sesion.nav).toMatchObject({ modo: 'descanso', descansoFin: fin });
  });
  it('alterna curl y skull crusher con 75 s, y se puede separar', () => {
    let s = nueva();
    s = correr(s, { tipo: 'ir', ejId: id(s, 'curl-barra-z'), ahora: reloj });
    s = { ...s, sesion: { ...s.sesion, nav: { ...s.sesion.nav, regresoId: null } } };
    s = correr(s, ...['press-banca', 'remo-apoyo', 'sentadilla'].map((e): Accion => ({ tipo: 'cortar', ejId: id(s, e), ahora: reloj, avanzar: false })));
    s = correr(s, rir(), guardar());
    expect(s.sesion.nav.descansoTotal).toBe(75);
    expect(s.series[0].alternadoCon).toBe('Skull crusher');
    s = correr(s, sigue());
    expect(ahoraEn(s)).toBe('skull-crusher');
    s = correr(s, rir(), guardar(), sigue());
    expect(ahoraEn(s)).toBe('curl-barra-z');
    s = correr(s, { tipo: 'separar', ejId: id(s, 'curl-barra-z') });
    expect(s.ejercicios.every((e) => e.parejaId === null)).toBe(true);
  });
  it('deshace una serie y un ejercicio agregado de una vez', () => {
    let s = correr(nueva(), { tipo: 'borrador', cambio: { peso: 72.5 } }, rir(1), guardar(), { tipo: 'deshacer' });
    expect(s.series).toHaveLength(0);
    expect(sugerencia(s, s.sesion.nav.ejId!)).toMatchObject({ peso: 72.5, reps: 5, rir: 1 });
    const total = s.ejercicios.length;
    s = correr(s, agregar('dominadas', true));
    expect(s.series).toHaveLength(4);
    s = correr(s, { tipo: 'deshacer' });
    expect([s.series.length, s.ejercicios.length]).toEqual([0, total]);
  });
  it('omitir se puede retomar y terminar antes guarda el motivo', () => {
    let s = nueva();
    const remo = id(s, 'remo-apoyo');
    s = correr(s, { tipo: 'cortar', ejId: remo, motivo: 'Estoy cansado', ahora: reloj, avanzar: false });
    expect(estadoEj(s, s.ejercicios[1])).toBe('omitido');
    s = correr(s, { tipo: 'terminar', motivo: 'No tengo tiempo', ahora: reloj });
    expect(s.sesion.nav.modo).toBe('fin');
    expect(s.ejercicios[1].motivo).toBe('Estoy cansado');
    s = correr(s, { tipo: 'ir', ejId: remo, ahora: reloj });
    expect([ahoraEn(s), faltan(s, remo), s.sesion.nav.modo]).toEqual(['remo-apoyo', 3, 'registrar']);
  });
  it('sustituir a la mitad conserva las series ya hechas con su ejercicio', () => {
    let s = series(nueva(), 5);
    s = correr(s, sustituir(s, 'remo-apoyo', 'remo-polea'));
    expect(s.ejercicios.filter((e) => e.planeadoId === 'remo-apoyo').map((e) => [e.hecho.id, e.seriesPlan, hechas(s, e.id), faltan(s, e.id)]))
      .toEqual([['remo-apoyo', 1, 1, 0], ['remo-polea', 2, 0, 2]]);
  });
  it('quitar los discos de 1 kg deja un peso que sí se arma', () => {
    let s = nueva();
    s = correr(s, { tipo: 'equipo', cambio: { discos } }, { tipo: 'borrador', cambio: { peso: 62 } }, { tipo: 'equipo', cambio: { discos: gym.discos } });
    expect(sugerencia(s, s.sesion.nav.ejId!).peso).toBe(60);
  });
  it('el volumen de la semana suma lo hecho hoy y lo previsto de los otros días', () => {
    let s = series(nueva(), 7); // 4 de banca y 3 de remo
    const b = { ...plan[0] };
    expect(volumenSemana(b, 2, [s], catalogo, false)).toMatchObject({ plan: { 'bíceps': 13.5 }, hecho: { 'bíceps': 1.5, espalda: 3, pecho: 4 }, proyectado: { 'bíceps': 13.5 } });
    s = correr(s, { tipo: 'cortar', ejId: id(s, 'curl-barra-z'), ahora: reloj, avanzar: false });
    expect(volumenSemana(b, 2, [s], catalogo, false).proyectado['bíceps']).toBe(10.5);
  });
  it('termina cuando no queda nada', () => {
    const s = series(nueva(), 18);
    expect(siguienteEj(s)).toBeNull();
    expect(s.sesion.nav.modo).toBe('fin');
  });
});

function agregar(e: string, hecho: boolean): Accion {
  return { tipo: 'agregar', id: 'nuevo-' + e, ids: ['a', 'b', 'c', 'd'], ejercicio: ej(e), series: 4, reps: 3, peso: 0, rir: 1, hecho, alternarCon: null, antes: '', pesoCorporal: 75, ahora: reloj };
}
function sustituir(s: EstadoSesion, de: string, a: string): Accion {
  const { objetivos, antes, aviso } = objetivosPara(ej(a), itemLibre(ej(a)), 3, plan[0], 2, gym, memoria);
  return { tipo: 'sustituir', ejId: id(s, de), nuevoId: 'sus', ejercicio: ej(a), objetivos, antes, aviso, motivo: 'Está ocupado', ahora: reloj };
}

describe('CSV', () => {
  const leer = (t: string) => t.replace('\uFEFF', '').trim().split('\r\n').map((l) => l.split(','));
  it('agregar, sustituir, una más y omitir salen con su motivo', () => {
    let s = nueva();
    s = correr(s, sustituir(s, 'remo-apoyo', 'remo-polea'), { tipo: 'fijarSeries', ejId: id(s, 'sentadilla'), n: 4 },
      { tipo: 'motivo', ejId: id(s, 'sentadilla'), motivo: 'Quiero más volumen' },
      { tipo: 'cortar', ejId: id(s, 'hip-thrust'), motivo: 'No tengo tiempo', ahora: reloj, avanzar: false });
    s = correr(series(s, 17), agregar('dominadas', true), { tipo: 'cierre', pesadez: 3, nota: 'Bien, "sin prisa"\nfin' }, { tipo: 'cerrar', ahora: reloj });
    const r = generarCSV({ sesiones: [s], estados: [], medidas: [{ fecha: '2027-01-04', peso: 75, cintura: null, brazo: null }] });
    expect(r.series.startsWith('\uFEFFfecha,hora')).toBe(true);
    const ejs = leer(r.ejercicios_sesion).slice(1).map((f) => f.slice(2));
    expect(ejs).toContainEqual(['remo-apoyo', 'remo-polea', '3', '3', 'sustituido', 'Está ocupado']);
    expect(ejs).toContainEqual(['sentadilla', 'sentadilla', '3', '4', 'completo', 'Quiero más volumen']);
    expect(ejs).toContainEqual(['hip-thrust', '', '2', '0', 'omitido', 'No tengo tiempo']);
    expect(ejs).toContainEqual(['', 'dominadas', '0', '4', 'agregado', 'Agregado al final']);
    const filas = leer(r.series);
    const col = (c: string) => COLUMNAS.series.indexOf(c);
    expect(filas).toHaveLength(22);
    for (const f of filas) expect(f).toHaveLength(COLUMNAS.series.length);
    const dom = filas.find((f) => f[col('ejercicio')] === 'Dominadas')!;
    expect([dom[col('peso_kg')], dom[col('lastre_kg')], dom[col('descanso_s')], dom[col('origen')]]).toEqual(['75', '0', '', 'agregado']);
    expect(filas.filter((f) => f[col('origen')] === 'extra')).toHaveLength(1);
    expect(filas.filter((f) => f[col('origen')] === 'sustituto')).toHaveLength(3);
    // Nada que Excel pueda convertir en fecha.
    expect(filas.slice(1).flatMap((f) => [f[col('reps_objetivo')], f[col('rir_objetivo')]]).some((v) => /^\d+[-/]\d+$/.test(v))).toBe(false);
    expect(r.sesiones).toContain('"Bien, ""sin prisa""\nfin"');
  });
  it('una sesión abierta no sale en los CSV', () => {
    expect(leer(generarCSV({ sesiones: [series(nueva(), 2)], estados: [], medidas: [] }).series)).toHaveLength(1);
  });
});
