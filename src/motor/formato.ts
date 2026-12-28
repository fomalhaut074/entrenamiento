// Textos y fechas. Las fechas usan la hora de tu teléfono, no la de Londres.
import repartos from '../config/repartos.json';
import type { EjercicioDeSesion, EjercicioPlaneado, Medida, ObjetivoSerie, Serie, TipoCarga } from './tipos';

export const num = (x: number) => String(Math.round(x * 100) / 100);
export const uno = (x: number) => (Math.round(x * 10) / 10).toFixed(1);
export const minuscula = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);
export const mayuscula = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const series = (n: number) => num(n) + (n === 1 ? ' serie' : ' series');
export const reloj = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');

/** "a, b y c"; usa "e" antes de i o hi. */
export function lista(partes: string[]): string {
  if (partes.length < 2) return partes.join('');
  const ultima = partes[partes.length - 1];
  return partes.slice(0, -1).join(', ') + (/^h?i(?!e)/i.test(ultima) ? ' e ' : ' y ') + ultima;
}

export const FULL_BODY = 'full-body';
const REPARTOS: Record<string, { nombre: string; csv: string; dias: Record<string, string> }> = repartos;
export const idsReparto = Object.keys(REPARTOS);
export const nombreReparto = (id = FULL_BODY) => REPARTOS[id]?.nombre ?? id;
export const repartoCSV = (id = FULL_BODY) => REPARTOS[id]?.csv ?? id;
/** "Torso" para el día A de torso, pierna, full; vacío en full body. */
export const apodoDia = (dia: string, reparto = FULL_BODY) => REPARTOS[reparto]?.dias[dia] ?? '';
/** "A, Torso", o solo "A" en full body. */
export const nombreDia = (dia: string, reparto?: string) => [dia, apodoDia(dia, reparto)].filter(Boolean).join(', ');

const dos = (n: number) => String(n).padStart(2, '0');
export function fechaISO(t: number | Date): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}
export function horaISO(t: number): string {
  const d = new Date(t);
  return `${dos(d.getHours())}:${dos(d.getMinutes())}`;
}
export const deISO = (f: string) => new Date(f + 'T12:00:00');
export function sumarDias(f: string, dias: number): string {
  const d = deISO(f);
  d.setDate(d.getDate() + dias);
  return fechaISO(d);
}
export const diasEntre = (a: string, b: string) => Math.round((deISO(b).getTime() - deISO(a).getTime()) / 86400000);

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function fechaCorta(f: string): string {
  const d = deISO(f);
  return `${d.getDate()} ${MESES[d.getMonth()]}`;
}

export const abreviatura: Record<Medida, string> = { reps: '', metros: ' m', segundos: ' s' };
export const palabra: Record<Medida, string> = { reps: 'repeticiones', metros: 'metros', segundos: 'segundos' };
export const salto: Record<Medida, number> = { reps: 1, metros: 5, segundos: 5 };

export function textoCarga(carga: number, cantidad: number, tipo: TipoCarga, medida: Medida, conKg = true): string {
  const peso = tipo === 'lastre' ? (carga ? `+${num(carga)}` : 'sin lastre') : num(carga);
  const kg = conKg && !(tipo === 'lastre' && !carga) ? ' kg' : '';
  return `${peso}${kg} × ${cantidad}${abreviatura[medida]}`;
}
export const textoSerie = (s: Serie, e: EjercicioDeSesion, conKg = false) =>
  textoCarga(s.carga, s.cantidad, e.hecho.carga, e.hecho.medida, conKg);

const rango = (a: number, b: number, sep: string) => (a === b ? String(a) : `${a}${sep}${b}`);
export const textoObjetivo = (o: ObjetivoSerie, medida: Medida) =>
  `${rango(o.repsMin, o.repsMax, '–')}${abreviatura[medida]} a RIR ${rango(o.rirMin, o.rirMax, '–')}`;
/** Lo que pide el plan: "3→4 × 5–8". */
export const receta = (e: EjercicioPlaneado, medida: Medida) =>
  `${rango(e.seriesInicio, e.seriesFin, '→')} × ${e.pesada ? `${rango(...e.pesada, '–')} y ` : ''}${rango(e.repsMin, e.repsMax, '–')}${abreviatura[medida]}`;
/** Para CSV: "8 a 10", porque Excel convierte "8-10" en una fecha. */
export const rangoCSV = (a: number, b: number) => rango(a, b, ' a ');
