// Puente entre la base de datos y el motor: lee filas, llama al motor y guarda el resultado.
import { pesosPosibles } from '../motor/discos';
import { lista, minuscula, textoSerie } from '../motor/formato';
import { calcularObjetivos, type Historial } from '../motor/objetivos';
import { ejerciciosDelDia, faseDe, repartoDelDia, seriesDe } from '../motor/plan';
import { semanaLibre, seriesAlResto } from '../motor/planear';
import { empezar, hechas, navInicial, reducir } from '../motor/sesion';
import { proponerSustitutos } from '../motor/sustitutos';
import { comoPlan, varianteInicial } from '../motor/variantes';
import type {
  BloqueCompleto, Dia, Ejercicio, EjercicioDeSesion, EjercicioPlaneado, EquipoDisponible, EstadoSesion, Marca, MedidaCorporal, Nivel, Sesion
} from '../motor/tipos';
import { ajuste, db } from './db';

export const nuevoId = () => crypto.randomUUID();

export async function cargarPlan(): Promise<BloqueCompleto[]> {
  const [bloques, dias, prioridades] = await Promise.all([db.bloques.orderBy('orden').toArray(), db.sesionesPlaneadas.toArray(), db.prioridades.toArray()]);
  return bloques.map((b) => ({
    ...b,
    dias: dias.filter((d) => d.bloqueId === b.id).sort((x, y) => (x.dia < y.dia ? -1 : 1)),
    prioridades: Object.fromEntries(prioridades.filter((p) => p.bloqueId === b.id).map((p) => [p.musculo, p.nivel])) as Record<string, Nivel>
  }));
}

export async function cargarSesion(id: string): Promise<EstadoSesion | null> {
  const [sesion, ejercicios, series] = await Promise.all([
    db.sesiones.get(id), db.ejerciciosSesion.where('sesionId').equals(id).sortBy('posicion'), db.series.where('sesionId').equals(id).sortBy('creada')
  ]);
  return sesion ? { sesion, ejercicios, series } : null;
}

export async function cargarTodas(): Promise<EstadoSesion[]> {
  const [sesiones, ejercicios, series] = await Promise.all([db.sesiones.orderBy('inicio').toArray(), db.ejerciciosSesion.toArray(), db.series.orderBy('creada').toArray()]);
  const ej = Map.groupBy(ejercicios, (e) => e.sesionId), se = Map.groupBy(series, (s) => s.sesionId);
  return sesiones.map((sesion) => ({
    sesion, ejercicios: (ej.get(sesion.id) ?? []).sort((a, b) => a.posicion - b.posicion), series: se.get(sesion.id) ?? []
  }));
}

// ---- Cambios al plan ----
const TABLAS_PLAN = [db.bloques, db.prioridades, db.sesionesPlaneadas, db.ajustes];
export interface UltimoCambio { cuando: number; descripcion: string; plan: BloqueCompleto[] }

async function escribirPlan(plan: BloqueCompleto[]) {
  await Promise.all([db.bloques.clear(), db.prioridades.clear(), db.sesionesPlaneadas.clear()]);
  await db.bloques.bulkAdd(plan.map(({ dias: _, prioridades: __, ...b }) => b));
  await db.prioridades.bulkAdd(plan.flatMap((b) => Object.entries(b.prioridades).map(([musculo, nivel]) => ({ id: `${b.id}:${musculo}`, bloqueId: b.id, musculo, nivel }))));
  await db.sesionesPlaneadas.bulkAdd(plan.flatMap((b) => b.dias));
}

/** Guarda el plan nuevo y conserva el anterior para poder deshacer. */
export async function guardarPlan(antes: BloqueCompleto[], ahora: BloqueCompleto[], descripcion: string) {
  await db.transaction('rw', TABLAS_PLAN, async () => {
    if (JSON.stringify(await cargarPlan()) !== JSON.stringify(antes)) throw new Error('El plan cambió en otra ventana. Vuelve a abrir esta pantalla.');
    await escribirPlan(ahora);
    await db.ajustes.put({ clave: 'planAnterior', valor: { cuando: Date.now(), descripcion, plan: antes } satisfies UltimoCambio });
  });
}

/** Solo se puede deshacer antes de la siguiente sesión: después, el plan nuevo ya es parte de lo que hiciste. */
export async function cambioPorDeshacer(): Promise<UltimoCambio | null> {
  const u = (await db.ajustes.get('planAnterior'))?.valor as UltimoCambio | undefined;
  return u && !(await db.sesiones.where('inicio').above(u.cuando).count()) ? u : null;
}
export async function deshacerPlan() {
  await db.transaction('rw', [...TABLAS_PLAN, db.sesiones], async () => {
    const u = await cambioPorDeshacer();
    if (!u) return;
    await escribirPlan(u.plan);
    await db.ajustes.delete('planAnterior');
  });
}

async function pasarAlPlan(s: EstadoSesion) {
  const { bloqueId, dia } = s.sesion;
  const [plan, sesiones, rec] = await Promise.all([cargarPlan(), db.sesiones.where('bloqueId').equals(bloqueId).toArray(), db.recomendaciones.get(`subida:${bloqueId}`)]);
  let bloque = plan.find((b) => b.id === bloqueId);
  const nombres: string[] = [];
  for (const e of s.ejercicios) {
    if (!bloque || !e.resto || !e.planeadoId || !comoPlan(e) || e.partido) continue;
    const r = seriesAlResto(bloque, dia, e.planeadoId, semanaLibre(sesiones, bloqueId, dia), hechas(s, e.id), rec?.decision === 'rechazada');
    if (r?.tipo !== 'cambio') continue;
    bloque = r.bloque;
    nombres.push(minuscula(e.planeadoNombre ?? e.hecho.nombre));
  }
  if (nombres.length) await guardarPlan(plan, plan.map((b) => (b.id === bloqueId ? bloque! : b)), `Series de ${lista(nombres)}, día ${dia}`);
}

/** Guarda solo las filas que cambiaron, todo o nada (una "transacción"). */
export async function guardarCambios(antes: EstadoSesion, ahora: EstadoSesion) {
  const viejos = new Set<unknown>([...antes.ejercicios, ...antes.series]);
  const idsE = new Set(ahora.ejercicios.map((e) => e.id)), idsS = new Set(ahora.series.map((s) => s.id));
  // Al cerrar, lo que elegiste para "el resto del bloque" se guarda junto con la sesión: o las dos cosas o ninguna.
  const alPlan = antes.sesion.estado === 'abierta' && ahora.sesion.estado === 'cerrada' && ahora.ejercicios.some((e) => e.resto);
  const tablas = [db.sesiones, db.ejerciciosSesion, db.series, ...(alPlan ? [...TABLAS_PLAN, db.recomendaciones] : [])];
  await db.transaction('rw', tablas, async () => {
    if (alPlan) await pasarAlPlan(ahora);
    if (ahora.sesion !== antes.sesion) await db.sesiones.put(ahora.sesion);
    await db.ejerciciosSesion.bulkPut(ahora.ejercicios.filter((e) => !viejos.has(e)));
    await db.series.bulkPut(ahora.series.filter((s) => !viejos.has(s)));
    await db.ejerciciosSesion.bulkDelete(antes.ejercicios.filter((e) => !idsE.has(e.id)).map((e) => e.id));
    await db.series.bulkDelete(antes.series.filter((s) => !idsS.has(s.id)).map((s) => s.id));
  });
}

/**
 * Cambia un gimnasio y, si estás entrenando ahí, también la sesión abierta.
 * Recibe una función y no un valor: así el cambio se aplica sobre lo último guardado.
 */
export async function cambiarGimnasio(id: string, f: (e: EquipoDisponible) => Partial<EquipoDisponible>) {
  await db.transaction('rw', db.gimnasios, db.sesiones, db.ejerciciosSesion, db.series, async () => {
    const g = await db.gimnasios.get(id);
    if (!g) throw new Error('Ese gimnasio ya no existe');
    await db.gimnasios.put({ ...g, ...f(g) });
    const abierta = await db.sesiones.where('estado').equals('abierta').first();
    if (!abierta || (abierta.gimnasioId ? abierta.gimnasioId !== id : abierta.gimnasio !== g.nombre)) return;
    const s = (await cargarSesion(abierta.id))!;
    await guardarCambios(s, reducir(s, { tipo: 'equipo', cambio: f(s.sesion.equipo) }));
  });
}

export async function descartarSesion(id: string) {
  await db.transaction('rw', db.sesiones, db.ejerciciosSesion, db.series, async () => {
    await db.sesiones.delete(id);
    await db.ejerciciosSesion.where('sesionId').equals(id).delete();
    await db.series.where('sesionId').equals(id).delete();
  });
}

// ---- Objetivos con tu historial ----
export interface Memoria {
  historial: Map<string, { series: Historial; antes: string }>;
  marcas: Record<string, Marca>;
  pesoCorporal: number | null;
  /** Por ejercicio del plan, las variantes con las que lo has hecho; primero la más reciente. */
  usadas: Map<string, string[]>;
}

/** Lo que ya sabe la app de ti: sesiones cerradas, marcas y último peso. */
export async function cargarMemoria(): Promise<Memoria> {
  const [todas, marcas, medidas] = await Promise.all([cargarTodas(), ajuste<Record<string, Marca>>('marcas'), db.medidas.orderBy('fecha').toArray()]);
  return memoriaDe(todas, marcas ?? {}, medidas);
}

/** Recibe las sesiones y las medidas de la más antigua a la más reciente. */
export function memoriaDe(todas: EstadoSesion[], marcas: Record<string, Marca>, medidas: MedidaCorporal[]): Memoria {
  const historial: Memoria['historial'] = new Map();
  const usadas: Memoria['usadas'] = new Map();
  for (const s of todas.filter((x) => x.sesion.estado === 'cerrada').reverse()) {
    for (const e of s.ejercicios) {
      const mias = s.series.filter((x) => x.ejercicioSesionId === e.id);
      if (!mias.length) continue;
      const h = historial.get(e.hecho.id) ?? { series: [], antes: mias.map((x) => textoSerie(x, e)).slice(0, 2).join(', ') };
      // La descarga usa pesos bajos a propósito: no sirve para calcular el siguiente.
      if (s.sesion.fase !== 'descarga') h.series.push(mias);
      historial.set(e.hecho.id, h);
    }
    // Las sesiones de antes de que hubiera variantes no cuentan como elección: ahí no se podía elegir.
    for (const e of [...s.ejercicios].reverse()) {
      if (!e.planeadoId || !e.hecho.familia || !comoPlan(e) || !s.series.some((x) => x.ejercicioSesionId === e.id)) continue;
      usadas.set(e.planeadoId, [...(usadas.get(e.planeadoId) ?? []), e.hecho.id]);
    }
  }
  return { historial, usadas, marcas, pesoCorporal: medidas.findLast((m) => m.peso !== null)?.peso ?? null };
}

export function objetivosPara(e: Ejercicio, item: EjercicioPlaneado, series: number, bloque: BloqueCompleto, semana: number, equipo: EquipoDisponible, m: Memoria) {
  const h = m.historial.get(e.id);
  const r = calcularObjetivos(item, {
    ejercicio: e, bloque, semana, series, pesos: pesosPosibles(e.carga, equipo), historial: h?.series ?? [], marca: m.marcas[e.id], pesoCorporal: m.pesoCorporal
  });
  return { ...r, antes: h?.antes ?? 'sin registro' };
}

/** El mismo objetivo del plan, adaptado al ejercicio que lo reemplaza. */
export function itemParaSustituto(item: EjercicioPlaneado, original: Ejercicio, nuevo: Ejercicio): EjercicioPlaneado {
  if (nuevo.musculo === original.musculo && nuevo.medida === original.medida) {
    return { ...item, ejercicioId: nuevo.id, pesada: nuevo.pesado ? item.pesada : null };
  }
  return { ...itemLibre(nuevo), seriesInicio: item.seriesInicio, seriesFin: item.seriesFin };
}
export const itemLibre = (e: Ejercicio): EjercicioPlaneado => ({
  ejercicioId: e.id, seriesInicio: e.base[0], seriesFin: e.base[0], repsMin: e.base[1], repsMax: e.base[2], pesada: null, alternaCon: null
});

export const FALTA_EQUIPO = 'Falta equipo';

interface Preparacion { bloque: BloqueCompleto; semana: number; dia: Dia; equipo: EquipoDisponible; catalogo: Ejercicio[]; memoria: Memoria; sinSubida: boolean; sesionId: string }

/** Arma los ejercicios del día y cambia los que hoy no se pueden hacer. */
export function prepararEjercicios(p: Preparacion): EjercicioDeSesion[] {
  const porId = new Map(p.catalogo.map((e) => [e.id, e]));
  const plan = ejerciciosDelDia(p.bloque, p.dia, p.semana);
  const usados = plan.map((e) => e.ejercicioId);
  const filas = plan.flatMap((item, posicion): EjercicioDeSesion[] => {
    const original = porId.get(item.ejercicioId);
    if (!original) return [];
    const n = seriesDe(item, p.bloque, p.semana, p.sinSubida);
    let hecho = original, motivo = '', hoy = n;
    const variante = varianteInicial(original, p.catalogo, p.equipo.equipos, p.memoria.usadas.get(original.id) ?? [], usados.filter((id) => id !== original.id));
    if (variante) { hecho = variante; usados.push(variante.id); } else {
      const nuevo = proponerSustitutos(original, p.catalogo, p.equipo.equipos, usados)[0];
      motivo = FALTA_EQUIPO;
      if (nuevo) { hecho = nuevo; usados.push(nuevo.id); } else hoy = 0;
    }
    const usado = hecho === original ? item : itemParaSustituto(item, original, hecho);
    const { objetivos, antes, aviso } = objetivosPara(hecho, usado, n, p.bloque, p.semana, p.equipo, p.memoria);
    return [{
      id: nuevoId(), sesionId: p.sesionId, posicion, planeadoId: original.id, planeadoNombre: original.nombre, ...(original.familia && { planeadoFamilia: original.familia }), hecho,
      seriesPlan: n, seriesHoy: hoy, objetivos, motivo, parejaId: null, dividido: false, antes, aviso
    }];
  });
  for (const item of plan) {
    if (!item.alternaCon) continue;
    const a = filas.find((f) => f.planeadoId === item.ejercicioId), b = filas.find((f) => f.planeadoId === item.alternaCon);
    if (a && b && !a.hecho.pesado && !b.hecho.pesado) a.parejaId = b.id;
  }
  return filas;
}

export async function crearSesion(p: Omit<Preparacion, 'sesionId' | 'catalogo' | 'memoria'> & { gimnasio: string; gimnasioId?: string }): Promise<string> {
  const [catalogo, memoria] = await Promise.all([db.ejercicios.toArray(), cargarMemoria()]);
  const id = nuevoId();
  const ahora = Date.now();
  const ejercicios = prepararEjercicios({ ...p, catalogo, memoria, sesionId: id });
  const estado = empezar({ sesion: { ...filaSesion(p.bloque, p.semana, p.dia, id, ahora), equipo: p.equipo, gimnasio: p.gimnasio, gimnasioId: p.gimnasioId, seriesPlaneadas: ejercicios.reduce((n, e) => n + e.seriesPlan, 0) }, ejercicios, series: [] }, ahora);
  await db.transaction('rw', db.sesiones, db.ejerciciosSesion, async () => {
    // Nunca hay dos sesiones abiertas a la vez.
    if (await db.sesiones.where('estado').equals('abierta').count()) throw new Error('Ya hay una sesión abierta');
    await db.sesiones.add(estado.sesion);
    await db.ejerciciosSesion.bulkAdd(estado.ejercicios);
  });
  return id;
}

export const filaSesion = (b: BloqueCompleto, semana: number, dia: Dia, id: string, ahora: number, reparto = repartoDelDia(b, dia, semana)): Sesion => ({
  id, estado: 'abierta', bloqueId: b.id, bloque: b.nombre, semana, dia, ...(reparto && { reparto }), fase: faseDe(b, semana), gimnasio: '',
  equipo: { equipos: [], discos: [], barraKg: 20, barraZKg: null, saltos: { mancuerna: 2, barraz: 2.5, polea: 2.5, maquina: 2.5, lastre: 2.5 } },
  inicio: ahora, fin: null, seriesPlaneadas: 0, pesadez: null, nota: '', respaldada: false, nav: navInicial
});

export async function saltarDia(b: BloqueCompleto, semana: number, dia: Dia, seriesPlaneadas: number) {
  const ahora = Date.now();
  await db.sesiones.add({ ...filaSesion(b, semana, dia, nuevoId(), ahora), estado: 'saltada', fin: ahora, seriesPlaneadas });
}
