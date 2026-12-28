// El mismo ejercicio con barra, mancuernas o máquina. Cada variante es un ejercicio del catálogo
// con su propio historial, porque 40 kg de barra no son 40 kg por mancuerna.
import { sepuede } from './sustitutos';
import type { Ejercicio, EjercicioDeSesion } from './tipos';

export const mismaFamilia = (a: Ejercicio, b: Ejercicio) => a.id === b.id || (!!a.familia && a.familia === b.familia);

/** Hizo lo que pide el plan, con la variante que sea. */
export const comoPlan = (e: EjercicioDeSesion) =>
  !!e.planeadoId && (e.planeadoId === e.hecho.id || (!!e.planeadoFamilia && e.planeadoFamilia === e.hecho.familia));

const ORDEN = ['Barra', 'Barra Z', 'Mancuernas', 'Máquina', 'Polea', 'Smith'];
const lugar = (e: Ejercicio) => (ORDEN.indexOf(e.variante ?? '') + ORDEN.length + 1) % (ORDEN.length + 1);

/**
 * Las variantes que puedes elegir hoy, contando la que ya haces.
 * `ocupados` son los otros ejercicios del día: así no sale dos veces el mismo.
 */
export function variantesDe(e: Ejercicio, catalogo: Ejercicio[], equipos: string[] | null, ocupados: string[] = []): Ejercicio[] {
  // La copia de una sesión vieja puede no traer familia: vale la del catálogo.
  const actual = catalogo.find((x) => x.id === e.id) ?? e;
  if (!actual.familia) return [];
  return [actual, ...catalogo.filter((x) => x.id !== e.id && x.familia === actual.familia && x.medida === e.medida && (!equipos || sepuede(x, equipos)) && !ocupados.includes(x.id))]
    .sort((a, b) => lugar(a) - lugar(b));
}

/** Con cuál empieza hoy: la última que usaste, la de inicio o la del plan; la primera que se pueda. Null si no hay equipo para ninguna. */
export function varianteInicial(e: Ejercicio, catalogo: Ejercicio[], equipos: string[], usadas: string[], ocupados: string[]): Ejercicio | null {
  const hay = variantesDe(e, catalogo, equipos, ocupados).filter((x) => sepuede(x, equipos));
  if (!e.familia) return sepuede(e, equipos) ? e : null;
  for (const id of [...usadas, e.primera, e.id]) {
    const x = hay.find((v) => v.id === id);
    // La del plan se usa tal como está en el catálogo.
    if (x) return x.id === e.id ? e : x;
  }
  return hay[0] ?? null;
}
