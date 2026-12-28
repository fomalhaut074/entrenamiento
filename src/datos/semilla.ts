// Convierte los JSON de src/config en las filas con las que arranca la base de datos.
import catalogo from '../config/catalogo.json';
import plan from '../config/plan.json';
import repartos from '../config/repartos.json';
import type { Bloque, Disco, Ejercicio, EjercicioPlaneado, Equipo, Gimnasio, Nivel, PrioridadMuscular, RecetaDia, SesionPlaneada, TipoBloque, TipoCarga, Medida } from '../motor/tipos';

interface EjercicioJSON {
  id: string; nombre: string; musculo: string; indirectos: string[]; equipo: string[]; carga: string; patron: string; base: number[];
  medida?: string; basico?: boolean; pesado?: boolean;
}

export const ejercicios: Ejercicio[] = (catalogo.ejercicios as EjercicioJSON[]).map((e) => ({
  ...e,
  carga: e.carga as TipoCarga,
  medida: (e.medida ?? 'reps') as Medida,
  basico: e.basico ?? false,
  pesado: e.pesado ?? false,
  base: e.base as [number, number, number]
}));
const porNombre = new Map(ejercicios.map((e) => [e.nombre, e.id]));

/** Lee textos como "Press banca 4×3–5 y 6" o "Curl con barra Z 3→4×6–8". */
export function leerEjercicio(texto: string): EjercicioPlaneado {
  const m = /^(.+?) (\d+)(?:→(\d+))?×(\d+)(?:–(\d+))?(?: y (\d+)(?:–(\d+))?)?(?: m)?$/.exec(texto);
  const id = m && porNombre.get(m[1]);
  if (!m || !id) throw new Error(`No entiendo este ejercicio del plan: ${texto}`);
  const [, , ini, fin, a, b, c, d] = m;
  const rango: [number, number] = [+a, +(b ?? a)];
  const ligera: [number, number] = c ? [+c, +(d ?? c)] : rango;
  return {
    ejercicioId: id, seriesInicio: +ini, seriesFin: +(fin ?? ini),
    repsMin: ligera[0], repsMax: ligera[1], pesada: c ? rango : null, alternaCon: null
  };
}

export const inicioPlan = plan.inicio;
export const bloques: Bloque[] = plan.bloques.map((b) => ({
  id: `bloque-${b.orden}`, orden: b.orden, nombre: b.nombre, tipo: b.tipo as TipoBloque, semanas: b.semanas, comida: b.comida,
  metas: b.metas as unknown as Bloque['metas'], escaleraPesada: 'escaleraPesada' in b
}));

export const prioridades: PrioridadMuscular[] = plan.bloques.flatMap((b) =>
  Object.entries(b.prioridades as Record<string, string[]>).flatMap(([nivel, musculos]) =>
    musculos.map((musculo) => ({ id: `bloque-${b.orden}:${musculo}`, bloqueId: `bloque-${b.orden}`, musculo, nivel: nivel as Nivel }))));

function leerDias(dias: Record<string, string[]>, porAlternar: string[][] = []): RecetaDia[] {
  const parejas = porAlternar.map((p) => p.map((n) => porNombre.get(n)!));
  return Object.entries(dias).map(([dia, textos]) => {
    const lista = textos.map(leerEjercicio);
    for (const [x, y] of parejas) {
      const a = lista.find((e) => e.ejercicioId === x), c = lista.find((e) => e.ejercicioId === y);
      if (a && c) { a.alternaCon = y; c.alternaCon = x; }
    }
    return { dia, ejercicios: lista };
  });
}

export const sesionesPlaneadas: SesionPlaneada[] = plan.bloques.flatMap((b) =>
  leerDias(b.dias, 'parejas' in b ? (b.parejas as string[][]) : [])
    .map(({ dia, ejercicios }) => ({ id: `bloque-${b.orden}:${dia}`, bloqueId: `bloque-${b.orden}`, dia, ejercicios })));

/** La receta de un bloque en otro reparto, si ya está planeada. Se lee al cambiar: así llega también a teléfonos con datos. */
export function recetaReparto(bloqueId: string, reparto: string): RecetaDia[] | undefined {
  const bloquesDe = (repartos as Record<string, { bloques: Record<string, { dias: Record<string, string[]>; parejas?: string[][] }> }>)[reparto]?.bloques;
  const x = bloquesDe?.[bloqueId];
  return x && leerDias(x.dias, x.parejas);
}

export const equipos: Equipo[] = catalogo.equipos.map(({ id, nombre }) => ({ id, nombre }));
export const discos: Disco[] = catalogo.discos.map(({ kg, pares }) => ({ kg, pares }));

const gimnasio = (id: string, nombre: string): Gimnasio => ({
  id, nombre,
  equipos: catalogo.equipos.filter((e) => e.disponible).map((e) => e.id),
  discos: catalogo.discos.filter((d) => d.disponible).map(({ kg, pares }) => ({ kg, pares })),
  barraKg: catalogo.barraKg, barraZKg: null, saltos: catalogo.saltos
});
export const gimnasios: Gimnasio[] = [gimnasio('principal', 'Mi gimnasio'), gimnasio('otro', 'Otro gimnasio')];
