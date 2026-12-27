// Series fraccionarias: una directa vale 1 y una indirecta vale 0.5 (en reglas.json).
import reglas from '../config/reglas.json';
import type { Ejercicio, Volumen } from './tipos';

type Musculos = Pick<Ejercicio, 'musculo' | 'indirectos'>;

export function sumarVolumen(total: Volumen, e: Musculos, n: number): Volumen {
  if (!n) return total;
  const r = { ...total, [e.musculo]: (total[e.musculo] ?? 0) + n * reglas.volumen.directa };
  for (const m of e.indirectos) r[m] = (r[m] ?? 0) + n * reglas.volumen.indirecta;
  return r;
}

export const volumenDe = (partes: { ejercicio: Musculos; series: number }[]): Volumen =>
  partes.reduce<Volumen>((v, p) => sumarVolumen(v, p.ejercicio, p.series), {});

export const juntar = (a: Volumen, b: Volumen): Volumen => {
  const r = { ...a };
  for (const [m, n] of Object.entries(b)) r[m] = (r[m] ?? 0) + n;
  return r;
};

/** Músculos que pasan del máximo útil en una sola sesión. */
export const excesos = (v: Volumen) => Object.keys(v).filter((m) => v[m] > reglas.volumen.avisoSesion);
