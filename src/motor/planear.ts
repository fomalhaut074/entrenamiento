// Cambios al plan. Cada función recibe el plan y devuelve otro nuevo, sin tocar el anterior:
// así se puede mostrar el antes y el después, y guardar solo si te gusta.
// Regla principal: lo que ya entrenaste no cambia. Un cambio vale desde la primera semana sin hacer de cada día.
import reglas from '../config/reglas.json';
import { FULL_BODY, lista, minuscula, nombreDia, nombreReparto, num, receta } from './formato';
import { conDescarga, diasDe, seriesDe, ultimaDeTrabajo, versionDe, volumenDelDia } from './plan';
import type { Bloque, BloqueCompleto, Dia, Ejercicio, EjercicioPlaneado, Nivel, RecetaDia, Sesion, SesionPlaneada, Volumen } from './tipos';
import { juntar, volumenDe } from './volumen';

type Hecha = Pick<Sesion, 'bloqueId' | 'semana' | 'dia'>;
type Catalogo = Map<string, Ejercicio>;
export const LETRAS = 'ABCDEF';
export const TEXTO_NIVEL: Record<Nivel, string> = { alta: 'alta', media: 'media', mantener: 'mantener', ninguno: 'sin trabajo directo' };

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const ultimaCon = (sesiones: Hecha[], bloqueId: string, dia?: Dia) =>
  Math.max(0, ...sesiones.filter((s) => s.bloqueId === bloqueId && (!dia || s.dia === dia)).map((s) => s.semana));

/** Primera semana en la que ese día todavía se puede cambiar. Cuenta también la sesión abierta. */
export const semanaLibre = (sesiones: Hecha[], bloqueId: string, dia: Dia) => ultimaCon(sesiones, bloqueId, dia) + 1;

/** Nueva receta de un día desde la semana `f`; las semanas anteriores conservan la suya. */
function conVersion(d: SesionPlaneada, f: number, ejercicios: EjercicioPlaneado[], reparto = d.reparto): SesionPlaneada {
  if (igual(ejercicios, d.ejercicios) && reparto === d.reparto) return d;
  const { previas: viejas = [], reparto: _, ...resto } = d, nueva = { ...resto, ejercicios, ...(reparto && reparto !== FULL_BODY && { reparto }) };
  if (f <= (d.desde ?? 1)) return nueva;
  const { ejercicios: antes, reparto: de } = versionDe(d, f - 1);
  return { ...nueva, previas: [...viejas.filter((p) => p.hasta < f - 1), { hasta: f - 1, ejercicios: antes, ...(de && { reparto: de }) }] };
}

// ---- "El resto del bloque" ----
export type Resto =
  /** El plan ya pedía eso desde la próxima vez: no hay nada que cambiar. */
  | { tipo: 'igual'; desde: number; series: number }
  | { tipo: 'cambio'; bloque: BloqueCompleto; dia: Dia; desde: number; hasta: number; antes: number; series: number; descarga: number | null };

/**
 * Deja `n` series de un ejercicio en los días que faltan de este bloque.
 * La descarga conserva sus series: sirve para recuperarte y no debe crecer con el volumen.
 */
export function seriesAlResto(b: BloqueCompleto, dia: Dia, ejercicioId: string, desde: number, n: number, sinSubida = false): Resto | null {
  const hasta = ultimaDeTrabajo(b);
  const d = b.dias.find((x) => x.dia === dia && x.hasta === undefined);
  const e = d?.ejercicios.find((x) => x.ejercicioId === ejercicioId);
  if (!d || !e || desde > hasta || n < 1) return null;
  const antes = seriesDe(e, b, desde, sinSubida);
  if (antes === n) return { tipo: 'igual', desde, series: n };
  const descarga = conDescarga(b) ? seriesDe(e, b, b.semanas, sinSubida) : null;
  // Si subes, el final previsto sigue siendo el tope: llegas antes, no se suma otra. Si bajas, se queda abajo.
  const nuevo: EjercicioPlaneado = { ...e, seriesInicio: n, seriesFin: n > antes ? Math.max(n, e.seriesFin) : n, ...(descarga !== null && { descarga }) };
  const cambiado = conVersion(d, desde, d.ejercicios.map((x) => (x === e ? nuevo : x)));
  return { tipo: 'cambio', bloque: { ...b, dias: b.dias.map((x) => (x === d ? cambiado : x)) }, dia, desde, hasta, antes, series: n, descarga };
}

// ---- Editar un bloque ----
export interface Edicion extends Pick<Bloque, 'nombre' | 'tipo' | 'semanas' | 'comida'> {
  prioridades: Record<string, Nivel>;
  dias: RecetaDia[];
}
const activos = (b: BloqueCompleto) => b.dias.filter((d) => d.hasta === undefined).sort((x, y) => (x.dia < y.dia ? -1 : 1));
export const edicionDe = (b: BloqueCompleto): Edicion => ({
  nombre: b.nombre, tipo: b.tipo, semanas: b.semanas, comida: b.comida, prioridades: b.prioridades, dias: activos(b).map(({ dia, ejercicios }) => ({ dia, ejercicios }))
});

/** Cuántas semanas puede durar. Lo ya entrenado no puede volverse descarga ni dejar de serlo. */
export function rangoSemanas(b: Bloque, sesiones: Hecha[]): [number, number] {
  const ultima = ultimaCon(sesiones, b.id);
  if (ultima >= b.semanas) return [b.semanas, b.semanas];
  return [ultima ? ultima + 1 : 1, reglas.plan.maximoSemanas];
}

/** Quita parejas que ya no existen en el día. */
const limpiar = (l: EjercicioPlaneado[]) => l.map((e) =>
  (e.alternaCon && l.find((x) => x.ejercicioId === e.alternaCon)?.alternaCon !== e.ejercicioId ? { ...e, alternaCon: null } : e));

/**
 * Cambia los días del bloque. `desdeDe` dice desde qué semana cambia cada día que ya existe,
 * y `desdeNuevo` desde cuál se pide un día que no estaba.
 */
function ponerDias(b: BloqueCompleto, recetas: RecetaDia[], desdeDe: (dia: Dia) => number, desdeNuevo: number, reparto?: string): SesionPlaneada[] {
  const vigentes = new Set(activos(b));
  const dias = b.dias.flatMap((d): SesionPlaneada[] => {
    if (!vigentes.has(d)) return [d];
    const f = Math.max(desdeDe(d.dia), d.desde ?? 1);
    const nuevo = recetas.find((x) => x.dia === d.dia);
    if (nuevo) return [conVersion(d, f, limpiar(nuevo.ejercicios), reparto)];
    return f <= (d.desde ?? 1) ? [] : [{ ...d, hasta: f - 1 }];
  });
  const suyo = reparto ?? repartoDe(b);
  for (const x of recetas) {
    if ([...vigentes].some((d) => d.dia === x.dia)) continue;
    const desde = Math.max(desdeNuevo, ...b.dias.filter((d) => d.dia === x.dia).map((d) => (d.hasta ?? 0) + 1));
    dias.push({ id: `${b.id}:${x.dia}:${desde}`, bloqueId: b.id, dia: x.dia, ejercicios: limpiar(x.ejercicios), ...(desde > 1 && { desde }), ...(suyo !== FULL_BODY && { reparto: suyo }) });
  }
  return dias;
}

/** Desde qué semana vale un cambio a ese día. Si hay un reparto por empezar, espera a que empiece. */
export const cambiaDesde = (b: BloqueCompleto, sesiones: Hecha[], dia: Dia) => Math.max(semanaLibre(sesiones, b.id, dia), inicioReparto(b));

/** `semanaActual` es la semana en curso si este es el bloque que estás haciendo. */
export function aplicarEdicion(b: BloqueCompleto, ed: Edicion, sesiones: Hecha[], semanaActual = 1): BloqueCompleto {
  // Un día nuevo empieza en la semana en curso: si contara desde la 1, el plan regresaría a pedírtelo.
  const dias = ponerDias(b, ed.dias, (dia) => cambiaDesde(b, sesiones, dia), Math.max(semanaActual, inicioReparto(b)));
  return { ...b, nombre: ed.nombre.trim(), tipo: ed.tipo, semanas: ed.semanas, comida: ed.comida.trim(), prioridades: ed.prioridades, dias };
}

// ---- Reparto: full body o torso, pierna, full ----
export const repartoDe = (b: BloqueCompleto) => activos(b)[0]?.reparto ?? FULL_BODY;
/** Semana en que empezó, o empezará, el reparto vigente. */
export const inicioReparto = (b: BloqueCompleto) => Math.max(1, ...activos(b).map((d) => {
  const p = d.previas?.findLast((x) => x.reparto !== d.reparto);
  return p ? p.hasta + 1 : 1;
}));
/** Primera semana sin sesiones: un reparto nuevo empieza ahí para no mezclar dos en la misma semana. */
export const semanaDeCambio = (b: Bloque, sesiones: Hecha[]) => ultimaCon(sesiones, b.id) + 1;

/** Pasa a otro reparto y guarda el actual, con tus ajustes. `inicial` es la receta si nunca lo has usado. */
export function cambiarReparto(b: BloqueCompleto, id: string, sesiones: Hecha[], inicial?: RecetaDia[]): BloqueCompleto {
  const actual = repartoDe(b), recetas = b.guardados?.[id] ?? inicial, f = semanaDeCambio(b, sesiones);
  if (id === actual || !recetas || f > b.semanas) return b;
  const { [id]: _, ...otros } = b.guardados ?? {};
  return { ...b, guardados: { ...otros, [actual]: edicionDe(b).dias }, dias: ponerDias(b, recetas, () => f, f, id) };
}

export function errorDe(ed: Edicion): string {
  if (!ed.nombre.trim()) return 'Escribe el nombre del bloque.';
  if (!ed.dias.length) return 'El bloque necesita al menos un día.';
  const vacio = ed.dias.find((d) => !d.ejercicios.length);
  return vacio ? `El día ${vacio.dia} no tiene ejercicios. Agrega uno o quita el día.` : '';
}

// ---- Mover, duplicar y borrar bloques ----
const numerar = (plan: BloqueCompleto[]) => plan.map((b, i) => (b.orden === i + 1 ? b : { ...b, orden: i + 1 }));
/** Desde qué lugar de la lista los bloques siguen intactos y se pueden mover. */
export function primeroLibre(plan: BloqueCompleto[], sesiones: Hecha[]): number {
  return plan.findLastIndex((b) => ultimaCon(sesiones, b.id) > 0) + 1;
}
export function mover(plan: BloqueCompleto[], id: string, paso: -1 | 1, sesiones: Hecha[]): BloqueCompleto[] {
  const i = plan.findIndex((b) => b.id === id), j = i + paso, libre = primeroLibre(plan, sesiones);
  if (i < libre || j < libre || j >= plan.length) return plan;
  const r = [...plan];
  [r[i], r[j]] = [r[j], r[i]];
  return numerar(r);
}
export function borrar(plan: BloqueCompleto[], id: string, sesiones: Hecha[]): BloqueCompleto[] {
  if (plan.length < 2 || plan.findIndex((b) => b.id === id) < primeroLibre(plan, sesiones)) return plan;
  return numerar(plan.filter((b) => b.id !== id));
}
/** La copia lleva la receta más reciente y queda justo después, o al final de lo ya empezado. */
export function duplicar(plan: BloqueCompleto[], id: string, nuevoId: string, sesiones: Hecha[]): BloqueCompleto[] {
  const i = plan.findIndex((b) => b.id === id), b = plan[i];
  const nombres = new Set(plan.map((x) => x.nombre)), raiz = b.nombre.replace(/ \d+$/, '');
  let k = 2;
  while (nombres.has(`${raiz} ${k}`)) k++;
  const limpia = ({ dia, ejercicios }: RecetaDia): RecetaDia => ({ dia, ejercicios: ejercicios.map(({ descarga: _, ...e }) => e) });
  const copia: BloqueCompleto = {
    ...b, id: nuevoId, nombre: `${raiz} ${k}`,
    ...(b.guardados && { guardados: Object.fromEntries(Object.entries(b.guardados).map(([r, l]) => [r, l.map(limpia)])) }),
    dias: activos(b).map((d) => ({ id: `${nuevoId}:${d.dia}`, bloqueId: nuevoId, ...limpia(d), ...(d.reparto && { reparto: d.reparto }) }))
  };
  const lugar = Math.max(i + 1, primeroLibre(plan, sesiones));
  return numerar([...plan.slice(0, lugar), copia, ...plan.slice(lugar)]);
}

// ---- Volumen y comparación ----
/** Series por semana de cada músculo: [al inicio, al final] del bloque. */
export function metasDe(b: BloqueCompleto, catalogo: Catalogo): Record<string, [number, number]> {
  const suma = (k: 'seriesInicio' | 'seriesFin') => activos(b).map((d) => volumenDe(d.ejercicios.flatMap((e) => {
    const ejercicio = catalogo.get(e.ejercicioId);
    return ejercicio ? [{ ejercicio, series: e[k] }] : [];
  }))).reduce(juntar, {} as Volumen);
  const [a, z] = [suma('seriesInicio'), suma('seriesFin')];
  return Object.fromEntries(Object.keys(z).map((m) => [m, [a[m] ?? 0, z[m]]]));
}
export const volumenDeSemana = (b: BloqueCompleto, semana: number, catalogo: Catalogo, sinSubida = false): Volumen =>
  diasDe(b, semana).map(({ dia }) => volumenDelDia(b, dia, semana, catalogo, sinSubida)).reduce(juntar, {} as Volumen);

/** Avisa solo de lo que este cambio empeora; no impide guardar. */
export function avisosDeVolumen(a: BloqueCompleto | undefined, b: BloqueCompleto, catalogo: Catalogo): string[] {
  const r: string[] = [], { avisoSesion, maximoSemana } = reglas.volumen;
  const fin = (x: BloqueCompleto | undefined) => (x ? metasDe(x, catalogo) : {});
  const porDia = (x: BloqueCompleto | undefined, dia: Dia) => {
    const d = x && activos(x).find((q) => q.dia === dia);
    return d ? volumenDe(d.ejercicios.flatMap((e) => { const ejercicio = catalogo.get(e.ejercicioId); return ejercicio ? [{ ejercicio, series: e.seriesFin }] : []; })) : {};
  };
  const antes = fin(a);
  for (const [m, [, v]] of Object.entries(fin(b))) {
    if (v > maximoSemana && v > (antes[m]?.[1] ?? 0)) r.push(`${num(v)} series de ${m} por semana pasan de ${maximoSemana}, el máximo que pusiste para una prioridad alta.`);
  }
  for (const { dia } of activos(b)) {
    const viejo = porDia(a, dia);
    for (const [m, v] of Object.entries(porDia(b, dia))) {
      if (v > avisoSesion && v > (viejo[m] ?? 0)) r.push(`El día ${dia} llega a ${num(v)} series de ${m}: pasando de ${avisoSesion} en un solo día, lo demás aporta poco.`);
    }
  }
  return r;
}

export interface CambioBloque { id: string; nombre: string; lineas: string[]; volumen: { musculo: string; antes: string; ahora: string }[]; avisos: string[] }
export interface Comparacion { bloques: CambioBloque[]; orden: { antes: string[]; ahora: string[] } | null; semanas: [number, number] }

const rango = (x?: [number, number]) => (!x ? '0' : x[0] === x[1] ? num(x[0]) : `${num(x[0])} a ${num(x[1])}`);
const totalSemanas = (p: BloqueCompleto[]) => p.reduce((n, b) => n + b.semanas, 0);

function lineasDe(a: BloqueCompleto, b: BloqueCompleto, catalogo: Catalogo): string[] {
  const r: string[] = [];
  if (a.nombre !== b.nombre) r.push(`Se llamaba ${a.nombre}.`);
  if (a.tipo !== b.tipo) r.push(`Objetivo: ${a.tipo} pasa a ${b.tipo}.`);
  if (a.semanas !== b.semanas) r.push(`Dura ${b.semanas} semanas en vez de ${a.semanas}.`);
  if (a.comida !== b.comida) r.push(`Comida: ${a.comida || 'sin nota'} pasa a ${b.comida || 'sin nota'}.`);
  for (const m of new Set([...Object.keys(a.prioridades), ...Object.keys(b.prioridades)])) {
    const x = a.prioridades[m] ?? 'ninguno', y = b.prioridades[m] ?? 'ninguno';
    if (x !== y) r.push(`Prioridad de ${m}: ${TEXTO_NIVEL[x]} pasa a ${TEXTO_NIVEL[y]}.`);
  }
  const nombre = (id: string) => minuscula(catalogo.get(id)?.nombre ?? 'un ejercicio borrado');
  const texto = (e: EjercicioPlaneado) => receta(e, catalogo.get(e.ejercicioId)?.medida ?? 'reps');
  const desde = (f: number) => (f > 1 ? `, desde la semana ${f}` : '');
  const [de, al] = [repartoDe(a), repartoDe(b)];
  if (de !== al) {
    // Ejercicio por ejercicio sería una lista enorme: aquí se entiende mejor ver cada día completo.
    r.push(`Reparto: ${nombreReparto(de)} pasa a ${nombreReparto(al)}${desde(inicioReparto(b))}.`);
    for (const d of activos(b)) r.push(`Día ${nombreDia(d.dia, d.reparto)}: ${lista(d.ejercicios.map((e) => `${nombre(e.ejercicioId)} ${texto(e)}`))}.`);
    return r;
  }
  for (const d of activos(a)) {
    if (activos(b).some((x) => x.dia === d.dia)) continue;
    r.push(`Se quita el día ${d.dia}${desde((b.dias.find((x) => x.id === d.id)?.hasta ?? 0) + 1)}.`);
  }
  for (const d of activos(b)) {
    const v = activos(a).find((x) => x.dia === d.dia);
    const f = Math.max((d.previas?.at(-1)?.hasta ?? 0) + 1, d.desde ?? 1);
    if (!v) { r.push(`Día ${d.dia} nuevo${desde(f)}: ${lista(d.ejercicios.map((e) => `${nombre(e.ejercicioId)} ${texto(e)}`))}.`); continue; }
    if (igual(v.ejercicios, d.ejercicios)) continue;
    const partes: string[] = [];
    for (const e of v.ejercicios) if (!d.ejercicios.some((x) => x.ejercicioId === e.ejercicioId)) partes.push(`se quita ${nombre(e.ejercicioId)}`);
    for (const e of d.ejercicios) {
      const x = v.ejercicios.find((q) => q.ejercicioId === e.ejercicioId);
      if (!x) partes.push(`se agrega ${nombre(e.ejercicioId)} ${texto(e)}`);
      else {
        if (texto(x) !== texto(e)) partes.push(`${nombre(e.ejercicioId)} ${texto(x)} pasa a ${texto(e)}`);
        if (x.alternaCon !== e.alternaCon) partes.push(e.alternaCon ? `${nombre(e.ejercicioId)} se alterna con ${nombre(e.alternaCon)}` : `${nombre(e.ejercicioId)} ya no se alterna`);
      }
    }
    const comunes = (l: EjercicioPlaneado[], otra: EjercicioPlaneado[]) => l.map((e) => e.ejercicioId).filter((id) => otra.some((x) => x.ejercicioId === id));
    if (!igual(comunes(v.ejercicios, d.ejercicios), comunes(d.ejercicios, v.ejercicios))) partes.push('cambia el orden');
    if (partes.length) r.push(`Día ${d.dia}${desde(f)}: ${partes.join('; ')}.`);
  }
  return r;
}

export function comparar(antes: BloqueCompleto[], ahora: BloqueCompleto[], catalogo: Catalogo): Comparacion {
  const bloques = ahora.flatMap((b): CambioBloque[] => {
    const a = antes.find((x) => x.id === b.id);
    if (!a || igual({ ...a, orden: 0 }, { ...b, orden: 0 })) return [];
    const [x, y] = [metasDe(a, catalogo), metasDe(b, catalogo)];
    const volumen = [...new Set([...Object.keys(x), ...Object.keys(y)])].map((musculo) => ({ musculo, antes: rango(x[musculo]), ahora: rango(y[musculo]) })).filter((v) => v.antes !== v.ahora);
    const lineas = lineasDe(a, b, catalogo);
    if (repartoDe(a) !== repartoDe(b) && !volumen.length) lineas.push('Las series por semana de cada músculo quedan igual.');
    return [{ id: b.id, nombre: b.nombre, lineas, volumen, avisos: avisosDeVolumen(a, b, catalogo) }];
  });
  const ids = (p: BloqueCompleto[]) => p.map((b) => b.id), fila = (b: BloqueCompleto) => `${b.nombre}, ${b.semanas} sem`;
  return {
    bloques, semanas: [totalSemanas(antes), totalSemanas(ahora)],
    orden: igual(ids(antes), ids(ahora)) ? null : { antes: antes.map(fila), ahora: ahora.map(fila) }
  };
}
