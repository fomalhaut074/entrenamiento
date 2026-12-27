// Cómo vas en cada ejercicio, músculo y medida. Solo lee: no recomienda nada (eso llega en la fase 4).
import reglas from '../config/reglas.json';
import { fechaISO, sumarDias } from './formato';
import { unRM } from './objetivos';
import { diasDe, posicionActual } from './plan';
import { volumenHecho, volumenSemana } from './semana';
import type { BloqueCompleto, Dia, Ejercicio, EstadoSesion, MedidaCorporal, Serie, Volumen } from './tipos';

export interface Punto { fecha: string; valor: number; serie: Serie; alternado: boolean }

/** Sesiones cerradas de un ejercicio, sin descargas: ahí el peso baja a propósito. */
function porSesion(sesiones: EstadoSesion[], ejercicioId: string) {
  return sesiones.filter((s) => s.sesion.estado === 'cerrada' && s.sesion.fase !== 'descarga')
    .map((s) => {
      const filas = new Set(s.ejercicios.filter((e) => e.hecho.id === ejercicioId).map((e) => e.id));
      return { fecha: fechaISO(s.sesion.inicio), series: s.series.filter((x) => filas.has(x.ejercicioSesionId)) };
    })
    .filter((s) => s.series.length > 0);
}

/** Ejercicios con registros; primero los que más has hecho. */
export function ejerciciosHechos(sesiones: EstadoSesion[]): { ejercicio: Ejercicio; sesiones: number }[] {
  const r = new Map<string, { ejercicio: Ejercicio; sesiones: number }>();
  for (const s of sesiones) {
    if (s.sesion.estado !== 'cerrada') continue;
    const vistos = new Map(s.ejercicios.filter((e) => s.series.some((x) => x.ejercicioSesionId === e.id)).map((e) => [e.hecho.id, e.hecho]));
    for (const [id, ejercicio] of vistos) r.set(id, { ejercicio, sesiones: (r.get(id)?.sesiones ?? 0) + 1 });
  }
  return [...r.values()].sort((a, b) => b.sesiones - a.sesiones || a.ejercicio.nombre.localeCompare(b.ejercicio.nombre, 'es'));
}

const mejor = (series: Serie[], valor: (s: Serie) => number | null) => {
  let m: { serie: Serie; valor: number } | null = null;
  for (const serie of series) {
    const v = valor(serie);
    if (v !== null && (!m || v > m.valor)) m = { serie, valor: v };
  }
  return m;
};

/** El mejor 1RM estimado de cada sesión. En dominadas y fondos incluye tu peso corporal. */
export function puntos1RM(sesiones: EstadoSesion[], e: Ejercicio): Punto[] {
  if (e.medida !== 'reps') return [];
  return porSesion(sesiones, e.id).flatMap(({ fecha, series }) => {
    const m = mejor(series, (s) => {
      if (e.carga === 'lastre' && s.pesoCorporal === null) return null;
      return unRM(s.carga + (s.pesoCorporal ?? 0), s.cantidad, s.rir);
    });
    return m ? [{ fecha, ...m, alternado: m.serie.alternadoCon !== '' }] : [];
  });
}

/**
 * Con un mismo peso, cuántas repeticiones podías hacer: las hechas más el RIR.
 * Sumar el RIR importa porque el plan pide acercarse al fallo con las semanas;
 * si no, haría parecer progreso lo que solo es más esfuerzo.
 */
export function repsPorPeso(sesiones: EstadoSesion[], e: Ejercicio): { carga: number; puntos: Punto[] }[] {
  const r = new Map<number, Punto[]>();
  for (const { fecha, series } of porSesion(sesiones, e.id)) {
    for (const [carga, mias] of Map.groupBy(series, (s) => s.carga)) {
      const m = mejor(mias, (s) => s.cantidad + (e.medida === 'reps' ? s.rir : 0))!;
      r.set(carga, [...(r.get(carga) ?? []), { fecha, ...m, alternado: m.serie.alternadoCon !== '' }]);
    }
  }
  return [...r].map(([carga, puntos]) => ({ carga, puntos })).sort((a, b) => b.puntos.length - a.puntos.length || b.carga - a.carga);
}

/** Del primer al último punto. Menos de 4 % no se puede distinguir de un día bueno o malo. */
export function cambio(puntos: Punto[]) {
  if (puntos.length < 2) return null;
  const parte = puntos.at(-1)!.valor / puntos[0].valor - 1;
  return { parte, ruido: Math.abs(parte) < reglas.progresion.ruido };
}

/**
 * Repeticiones ganadas con el mismo peso. Una repetición más parece un 8 %, pero en fuerza
 * es cerca del 2 %: por eso el ruido se mide en 1RM y no en repeticiones.
 */
export function cambioReps(puntos: Punto[]) {
  if (puntos.length < 2) return null;
  const a = puntos[0].valor, b = puntos.at(-1)!.valor;
  return { diferencia: b - a, ruido: Math.abs((30 + b) / (30 + a) - 1) < reglas.progresion.ruido };
}

export interface SemanaVolumen { bloque: BloqueCompleto; semana: number; plan: Volumen; hecho: Volumen; enCurso: boolean; dias: { dia: Dia; hecho: Volumen }[] }

/** Volumen hecho y previsto de cada semana del plan, hasta donde vas. */
export function historialVolumen(plan: BloqueCompleto[], sesiones: EstadoSesion[], catalogo: Map<string, Ejercicio>, sinSubida: Set<string>): SemanaVolumen[] {
  const p = posicionActual(plan, sesiones.map((s) => s.sesion));
  const r: SemanaVolumen[] = [];
  for (const bloque of [...plan].sort((a, b) => a.orden - b.orden)) {
    for (let semana = 1; semana <= bloque.semanas; semana++) {
      const enCurso = p?.bloque.id === bloque.id && p.semana === semana;
      const mias = sesiones.filter((s) => s.sesion.bloqueId === bloque.id && s.sesion.semana === semana);
      const { plan: previsto, hecho } = volumenSemana(bloque, semana, mias, catalogo, sinSubida.has(bloque.id));
      r.push({
        bloque, semana, plan: previsto, hecho, enCurso,
        dias: diasDe(bloque, semana).map(({ dia }) => { const s = mias.find((x) => x.sesion.dia === dia); return { dia, hecho: s ? volumenHecho(s) : {} }; })
      });
      if (enCurso) return r;
    }
  }
  return r;
}

export interface PuntoMedida { fecha: string; valor: number }
export const puntosMedida = (medidas: MedidaCorporal[], k: 'peso' | 'cintura' | 'brazo'): PuntoMedida[] =>
  medidas.filter((m) => m[k] !== null).map((m) => ({ fecha: m.fecha, valor: m[k]! })).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));

/** Media de los 7 días que terminan en cada fecha: quita el ruido de agua y comida. */
export const media7 = (p: PuntoMedida[]): PuntoMedida[] => p.map(({ fecha }) => {
  const v = p.filter((x) => x.fecha > sumarDias(fecha, -7) && x.fecha <= fecha);
  return { fecha, valor: v.reduce((n, x) => n + x.valor, 0) / v.length };
});
