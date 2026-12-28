// En qué parte del plan vas y cuántas series tocan.
import reglas from '../config/reglas.json';
import { diasEntre, sumarDias, fechaISO } from './formato';
import type { Bloque, BloqueCompleto, Dia, Ejercicio, EjercicioPlaneado, Fase, Sesion, SesionPlaneada, Volumen } from './tipos';
import { volumenDe } from './volumen';

export const conDescarga = (b: Bloque) => b.semanas >= reglas.descarga.semanasMinimas;
/** Última semana antes de la descarga. */
export const ultimaDeTrabajo = (b: Bloque) => (conDescarga(b) ? b.semanas - 1 : b.semanas);

/** La receta de un día en una semana: la vigente o la que tenía entonces. */
export const versionDe = (d: SesionPlaneada, semana: number): { ejercicios: EjercicioPlaneado[]; reparto?: string } =>
  d.previas?.find((p) => p.hasta >= semana) ?? d;
export const ejerciciosDe = (d: SesionPlaneada, semana: number) => versionDe(d, semana).ejercicios;

/** Los días que tocan en una semana, con su receta de esa semana. */
export const diasDe = (b: BloqueCompleto, semana: number): { dia: Dia; ejercicios: EjercicioPlaneado[]; reparto?: string }[] =>
  b.dias.filter((d) => (d.desde ?? 1) <= semana && semana <= (d.hasta ?? Infinity)).map((d) => {
    const { ejercicios, reparto } = versionDe(d, semana);
    return { dia: d.dia, ejercicios, ...(reparto && { reparto }) };
  });
/** El reparto de un día en esa semana; undefined es full body. */
export const repartoDelDia = (b: BloqueCompleto, dia: Dia, semana: number) => diasDe(b, semana).find((d) => d.dia === dia)?.reparto;
export const ejerciciosDelDia = (b: BloqueCompleto, dia: Dia, semana: number) => diasDe(b, semana).find((d) => d.dia === dia)?.ejercicios ?? [];

export function faseDe(b: Bloque, semana: number): Fase {
  if (conDescarga(b) && semana === b.semanas) return 'descarga';
  return b.orden === 1 && semana === 1 ? 'regreso' : 'normal';
}

/** Series de un ejercicio esa semana. Desde la semana 5 sube de una en una hasta el final previsto. */
export function seriesDe(e: EjercicioPlaneado, b: Bloque, semana: number, sinSubida = false): number {
  const extra = Math.max(0, semana - reglas.progresion.semanaSubida + 1);
  const base = sinSubida ? e.seriesInicio : Math.min(e.seriesFin, e.seriesInicio + extra);
  const fase = faseDe(b, semana);
  if (fase === 'descarga') return e.descarga ?? Math.max(1, Math.round(base * reglas.descarga.series));
  if (fase === 'regreso') return Math.max(1, Math.round(base * reglas.inicio.seriesSemana1));
  return base;
}

export const seriesDelDia = (b: BloqueCompleto, dia: Dia, semana: number, sinSubida = false) =>
  ejerciciosDelDia(b, dia, semana).reduce((n, e) => n + seriesDe(e, b, semana, sinSubida), 0);

export function volumenDelDia(b: BloqueCompleto, dia: Dia, semana: number, catalogo: Map<string, Ejercicio>, sinSubida = false): Volumen {
  return volumenDe(ejerciciosDelDia(b, dia, semana).flatMap((e) => {
    const ejercicio = catalogo.get(e.ejercicioId);
    return ejercicio ? [{ ejercicio, series: seriesDe(e, b, semana, sinSubida) }] : [];
  }));
}

type SesionMinima = Pick<Sesion, 'id' | 'bloqueId' | 'semana' | 'dia' | 'estado' | 'inicio'>;

export interface Posicion {
  bloque: BloqueCompleto;
  semana: number;
  /** Días ya hechos o saltados de esta semana. */
  listos: Record<Dia, SesionMinima>;
  pendientes: Dia[];
}

/**
 * La primera semana con algún día pendiente. No mira el calendario:
 * si faltas dos semanas, el plan te espera donde lo dejaste.
 */
export function posicionActual(bloques: BloqueCompleto[], sesiones: SesionMinima[]): Posicion | null {
  const listas = sesiones.filter((s) => s.estado !== 'abierta');
  for (const bloque of [...bloques].sort((a, b) => a.orden - b.orden)) {
    for (let semana = 1; semana <= bloque.semanas; semana++) {
      const listos: Record<Dia, SesionMinima> = {};
      for (const s of listas) if (s.bloqueId === bloque.id && s.semana === semana) listos[s.dia] = s;
      const pendientes = diasDe(bloque, semana).map((d) => d.dia).filter((d) => !listos[d]);
      if (pendientes.length) return { bloque, semana, listos, pendientes };
    }
  }
  return null;
}

/** Cuántos días hiciste la semana anterior del plan, o null si no hay anterior. */
export function semanaAnterior(bloques: BloqueCompleto[], sesiones: SesionMinima[], p: Posicion) {
  const previo = p.semana > 1 ? p.bloque : bloques.find((b) => b.orden === p.bloque.orden - 1);
  if (!previo) return null;
  const semana = p.semana > 1 ? p.semana - 1 : previo.semanas;
  const hechos = sesiones.filter((s) => s.bloqueId === previo.id && s.semana === semana && s.estado === 'cerrada').length;
  return { hechos, total: diasDe(previo, semana).length };
}

export interface FechasBloque { bloqueId: string; inicio: string; fin: string; terminado: boolean }

/** Fechas estimadas: parte de donde vas hoy y supone una semana de calendario por semana del plan. */
export function fechasEstimadas(bloques: BloqueCompleto[], sesiones: SesionMinima[], hoy: string, inicioPlan: string): FechasBloque[] {
  const p = posicionActual(bloques, sesiones);
  const dia = (s: SesionMinima) => fechaISO(s.inicio);
  let cursor = '';
  return [...bloques].sort((a, b) => a.orden - b.orden).map((b) => {
    const mias = sesiones.filter((s) => s.bloqueId === b.id).map((s) => ({ f: dia(s), semana: s.semana })).sort((x, y) => (x.f < y.f ? -1 : 1));
    if (!p || b.orden < p.bloque.orden) {
      const r = { bloqueId: b.id, inicio: mias[0]?.f ?? inicioPlan, fin: mias.at(-1)?.f ?? inicioPlan, terminado: true };
      cursor = sumarDias(r.fin, 1);
      return r;
    }
    let inicio: string, fin: string;
    if (b.id === p.bloque.id) {
      // La semana en curso empieza en su primera sesión; si no hay, hoy (o el inicio del plan).
      const base = hoy > inicioPlan ? hoy : inicioPlan;
      const semana = mias.find((s) => s.semana === p.semana)?.f ?? base;
      inicio = mias[0]?.f ?? semana;
      fin = sumarDias(semana, (b.semanas - p.semana + 1) * 7 - 1);
      if (diasEntre(fin, hoy) > 0) fin = hoy;
    } else {
      inicio = cursor;
      fin = sumarDias(cursor, b.semanas * 7 - 1);
    }
    cursor = sumarDias(fin, 1);
    return { bloqueId: b.id, inicio, fin, terminado: false };
  });
}
