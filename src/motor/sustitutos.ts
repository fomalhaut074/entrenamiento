// Qué ejercicio puede reemplazar a otro con el equipo que hay.
import type { Ejercicio } from './tipos';

export const sepuede = (e: Ejercicio, equipos: string[]) => e.equipo.every((q) => equipos.includes(q));

/** Mismo músculo directo y equipo disponible; primero los que hacen el mismo movimiento. */
export function proponerSustitutos(e: Ejercicio, catalogo: Ejercicio[], equipos: string[], evitar: string[] = []): Ejercicio[] {
  const puntos = (x: Ejercicio) =>
    (x.patron === e.patron ? 4 : 0) + (x.basico === e.basico ? 2 : 0) - (evitar.includes(x.id) ? 8 : 0);
  return catalogo
    .filter((x) => x.id !== e.id && x.musculo === e.musculo && x.medida === e.medida && sepuede(x, equipos))
    .sort((a, b) => puntos(b) - puntos(a));
}
