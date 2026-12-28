// Quince semanas de entrenamientos INVENTADOS para probar las gráficas. Nada de aquí es de una persona real.
// Usa el mismo motor que la app: una persona simulada sigue el plan, con días buenos, malos y cambios.
import { redondearAbajo, pesosPosibles } from '../motor/discos';
import { fechaISO, sumarDias } from '../motor/formato';
import { PRIMERA_VEZ } from '../motor/objetivos';
import { ejercicio, empezar, hechas, objetivoDe, reducir, sugerencia, type Accion } from '../motor/sesion';
import type { BloqueCompleto, Ejercicio, EstadoDiario, EstadoSesion, Marca, MedidaCorporal } from '../motor/tipos';
import { cargarPlan, filaSesion, itemLibre, memoriaDe, objetivosPara, prepararEjercicios } from './consultas';
import { db, guardarAjuste } from './db';
import { gimnasios } from './semilla';

/** Números al azar que siempre salen iguales, para poder repetir la prueba. */
function azar(semilla: number) {
  let a = semilla;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fuerza inventada (1RM) de cada ejercicio; los que faltan usan un valor según el tipo de carga.
const FUERZA: Record<string, number> = {
  'press-banca': 80, sentadilla: 110, 'press-militar': 52, 'peso-muerto-rumano': 105, 'hip-thrust': 140, 'hip-thrust-maquina': 140, dominadas: 92, fondos: 98,
  'remo-apoyo': 34, 'press-inclinado-mancuernas': 32, shrugs: 44, 'elevaciones-laterales': 14, pajaros: 14, 'calf-raise': 95
};
const POR_CARGA = { barra: 70, barraz: 38, mancuerna: 20, polea: 46, maquina: 65, lastre: 90 };
export const MARCAS_INVENTADAS: Record<string, Marca> = { 'press-banca': { peso: 70, reps: 4 }, sentadilla: { peso: 95, reps: 5 }, 'hip-thrust': { peso: 120, reps: 6 } };

export interface Inventados { sesiones: EstadoSesion[]; estados: EstadoDiario[]; medidas: MedidaCorporal[]; marcas: Record<string, Marca> }

export function inventar(plan: BloqueCompleto[], catalogo: Ejercicio[], hoy: string): Inventados {
  const r = azar(7);
  const ruido = (x: number) => (r() + r() - 1) * x;
  const gym = gimnasios[0];
  const SEMANAS = 14, PAUSA_TRAS = 26; // sesiones antes de unos días sin entrenar
  const dias: { bloque: BloqueCompleto; semana: number; dia: string; offset: number }[] = [];
  let k = 0;
  for (const bloque of plan) for (let semana = 1; semana <= bloque.semanas; semana++) {
    if (k >= SEMANAS * 3 - 1) break; // la última semana queda sin terminar
    bloque.dias.forEach(({ dia }, i) => {
      if (k < SEMANAS * 3 - 1) dias.push({ bloque, semana, dia, offset: Math.floor(k / 3) * 7 + i * 2 + (k >= PAUSA_TRAS ? 9 : 0) });
      k++;
    });
  }
  const inicio = sumarDias(hoy, -1 - dias.at(-1)!.offset);

  const medidas: MedidaCorporal[] = [];
  for (let d = 0; sumarDias(inicio, d) <= hoy; d++) {
    const mide = d % 28 === 0, pesa = d % 7 === 0 || d % 7 === 2 || d % 7 === 5;
    if (!mide && !pesa) continue;
    medidas.push({
      fecha: sumarDias(inicio, d), peso: Math.round((71 + d * 0.018 + ruido(0.7)) * 10) / 10,
      cintura: mide ? Math.round((80 + d * 0.006 + ruido(0.3)) * 10) / 10 : null, brazo: mide ? Math.round((33.5 + d * 0.011 + ruido(0.2)) * 10) / 10 : null
    });
  }

  const sesiones: EstadoSesion[] = [], estados: EstadoDiario[] = [];
  let n = 0;
  const id = () => `inventado-${++n}`;
  dias.forEach(({ bloque, semana, dia, offset }, i) => {
    const fecha = sumarDias(inicio, offset);
    let ahora = new Date(`${fecha}T18:${String(5 + Math.floor(r() * 40)).padStart(2, '0')}:00`).getTime();
    const sesionId = id();
    const base = { ...filaSesion(bloque, semana, dia, sesionId, ahora), gimnasio: gym.nombre, gimnasioId: gym.id, equipo: gym };
    if (i === 16) { // un día saltado
      sesiones.push({ sesion: { ...base, estado: 'saltada', fin: ahora, seriesPlaneadas: 18, respaldada: true }, ejercicios: [], series: [] });
      return;
    }
    const nota = (centro: number) => Math.min(5, Math.max(1, Math.round(centro + ruido(1.6))));
    estados.push({ fecha, energia: nota(3.7), cuerpo: nota(3.5), bienestar: nota(4), calma: nota(3.6), ganas: nota(4), sueno: Math.round((7.2 + ruido(1.6)) * 2) / 2 });

    const memoria = memoriaDe(sesiones, MARCAS_INVENTADAS, medidas.filter((m) => m.fecha <= fecha));
    const ejs = prepararEjercicios({ bloque, semana, dia, equipo: gym, catalogo, memoria, sinSubida: false, sesionId });
    let s = empezar({ sesion: { ...base, seriesPlaneadas: ejs.reduce((t, e) => t + e.seriesPlan, 0) }, ejercicios: ejs, series: [] }, ahora);
    const hacer = (a: Accion) => { s = reducir(s, a); };
    const fila = (ej: string) => s.ejercicios.find((e) => e.planeadoId === ej)?.id;

    // Cambios como los que haces en el gimnasio.
    const hip = fila('hip-thrust'), curl = fila('curl-barra-z'), sent = fila('sentadilla'), remo = fila('remo-apoyo');
    if ((i === 6 || i === 18) && hip) hacer({ tipo: 'cortar', ejId: hip, motivo: 'No tengo tiempo', ahora, avanzar: false });
    if (i === 9 && curl) hacer({ tipo: 'separar', ejId: curl });
    if (i === 12 && sent) { hacer({ tipo: 'fijarSeries', ejId: sent, n: 6 }); hacer({ tipo: 'motivo', ejId: sent, motivo: 'Quiero más volumen' }); }
    if (i === 15 && remo) {
      const nuevo = catalogo.find((e) => e.id === 'remo-polea')!;
      hacer({ tipo: 'sustituir', ejId: remo, nuevoId: id(), ejercicio: nuevo, ...objetivosPara(nuevo, itemLibre(nuevo), 3, bloque, semana, gym, memoria), motivo: 'Está ocupado', ahora });
    }

    const delDia = 1 + ruido(0.025);
    const fuerza = (e: Ejercicio) => {
      // La sentadilla deja de mejorar a la mitad, para ver una gráfica estancada.
      const semanas = e.id === 'sentadilla' ? Math.min(6, offset / 7) : offset / 7;
      return (FUERZA[e.id] ?? POR_CARGA[e.carga]) * (1 + semanas * 0.007) * delDia;
    };
    for (let vuelta = 0; s.sesion.nav.modo !== 'fin' && vuelta < 80; vuelta++) {
      const e = ejercicio(s, s.sesion.nav.ejId)!;
      const o = objetivoDe(e, hechas(s, e.id)), b = sugerencia(s, e.id);
      const cuerpo = e.hecho.carga === 'lastre' ? memoria.pesoCorporal ?? 71 : 0;
      const rm = fuerza(e.hecho) * (1 - hechas(s, e.id) * 0.008);
      let { peso } = b;
      // Si es la primera vez o el peso le queda muy ligero, elige otro, como haría cualquiera.
      const sobra = 30 * (rm / (peso + cuerpo) - 1) - o.repsMax - o.rirMax;
      if (e.hecho.medida === 'reps' && s.sesion.fase !== 'descarga' && ((e.aviso === PRIMERA_VEZ && hechas(s, e.id) === 0) || sobra >= 2)) {
        peso = Math.max(peso, redondearAbajo(Math.max(0, rm / (1 + (o.repsMax + o.rirMax) / 30) - cuerpo), pesosPosibles(e.hecho.carga, gym)));
      }
      const posibles = e.hecho.medida === 'reps' ? Math.max(1, Math.round(30 * (rm / (peso + cuerpo) - 1))) : 99;
      const reps = e.hecho.medida === 'reps' ? Math.max(1, Math.min(Math.max(o.repsMax, b.reps), posibles - o.rirMin)) : o.reps;
      const rir = e.hecho.medida === 'reps' ? Math.min(4, Math.max(0, posibles - reps)) : 2;
      const molestia = i === 22 && e.hecho.id === 'press-militar' ? { fallo: false, articulacion: 'Hombro', dolor: 3, nota: '' } : undefined;
      hacer({ tipo: 'borrador', cambio: { peso, reps, rir, mas: molestia } });
      ahora += 45000;
      hacer({ tipo: 'guardar', id: id(), ahora, pesoCorporal: memoria.pesoCorporal });
      ahora = s.sesion.nav.descansoFin! + Math.floor(r() * 30000);
      hacer({ tipo: 'siguiente', ahora });
    }
    if (i === 3 || i === 21) {
      const extra = catalogo.find((e) => e.id === 'dominadas')!;
      hacer({ tipo: 'agregar', id: id(), ids: [id(), id(), id()], ejercicio: extra, series: 3, reps: 5, peso: 0, rir: 2, hecho: true, alternarCon: null, antes: '', pesoCorporal: memoria.pesoCorporal, ahora });
    }
    hacer({ tipo: 'cierre', pesadez: nota(3), nota: i % 9 === 0 ? 'Nota inventada: buena sesión' : '' });
    hacer({ tipo: 'cerrar', ahora });
    sesiones.push({ ...s, sesion: { ...s.sesion, respaldada: i < dias.length - 2 } });
  });
  return { sesiones, estados, medidas, marcas: MARCAS_INVENTADAS };
}

/** Llena la base de prueba una sola vez. */
export async function prepararPrueba() {
  if (await db.sesiones.count()) return;
  const hoy = fechaISO(Date.now());
  const d = inventar(await cargarPlan(), await db.ejercicios.toArray(), hoy);
  await db.transaction('rw', [db.sesiones, db.ejerciciosSesion, db.series, db.estadosDiarios, db.medidas, db.ajustes], async () => {
    await db.sesiones.bulkPut(d.sesiones.map((s) => s.sesion));
    await db.ejerciciosSesion.bulkPut(d.sesiones.flatMap((s) => s.ejercicios));
    await db.series.bulkPut(d.sesiones.flatMap((s) => s.series));
    await db.estadosDiarios.bulkPut(d.estados);
    await db.medidas.bulkPut(d.medidas);
    await guardarAjuste('ultimoRespaldo', sumarDias(hoy, -5));
    await guardarAjuste('marcas', d.marcas);
  });
}
