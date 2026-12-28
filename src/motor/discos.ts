// Qué pesos se pueden armar de verdad con el equipo que hay.
import type { Disco, EquipoDisponible, TipoCarga } from './tipos';

const EPS = 0.001;
const cache = new Map<string, Map<number, number[]>>();

/**
 * Todas las sumas posibles por lado y, para cada una, la combinación con menos discos.
 * Las claves van en centésimas de kilo: con enteros, 1.25 + 1.25 siempre da justo 2.5.
 */
export function combinacionesPorLado(discos: Disco[]): Map<number, number[]> {
  const clave = JSON.stringify(discos);
  const previa = cache.get(clave);
  if (previa) return previa;
  let sumas = new Map<number, number[]>([[0, []]]);
  for (const d of [...discos].sort((a, b) => b.kg - a.kg)) {
    const nuevas = new Map(sumas);
    for (const [suma, combo] of sumas) {
      for (let n = 1; n <= d.pares; n++) {
        const s = suma + Math.round(d.kg * 100) * n;
        const c = [...combo, ...Array<number>(n).fill(d.kg)];
        const actual = nuevas.get(s);
        if (!actual || c.length < actual.length) nuevas.set(s, c);
      }
    }
    sumas = nuevas;
  }
  cache.set(clave, sumas);
  return sumas;
}

const conBarra = (barra: number, discos: Disco[]) =>
  [...combinacionesPorLado(discos).keys()].map((s) => barra + (s * 2) / 100).sort((a, b) => a - b);

const escalera = (desde: number, paso: number, hasta: number) => {
  const r: number[] = [];
  for (let i = 0; desde + i * paso <= hasta; i++) r.push(Math.round((desde + i * paso) * 100) / 100);
  return r;
};

/** Pesos por los que pasan los botones − y +, de menor a mayor. */
export function pesosPosibles(tipo: TipoCarga, eq: EquipoDisponible): number[] {
  switch (tipo) {
    case 'barra': return conBarra(eq.barraKg, eq.discos);
    case 'barraz': return eq.barraZKg === null ? escalera(eq.saltos.barraz, eq.saltos.barraz, 120) : conBarra(eq.barraZKg, eq.discos);
    case 'mancuerna': return escalera(eq.saltos.mancuerna, eq.saltos.mancuerna, 80);
    case 'polea': return escalera(eq.saltos.polea, eq.saltos.polea, 200);
    case 'maquina': return escalera(eq.saltos.maquina, eq.saltos.maquina, 250);
    case 'lastre': return eq.equipos.includes('cadena') ? escalera(0, eq.saltos.lastre, 100) : [0];
  }
}

/** Si se llega a ese peso con − y +. Si no, lo escribiste tú y no se redondea. */
export const armable = (peso: number, pesos: number[]) => pesos.some((p) => Math.abs(p - peso) < EPS);

/** Discos por lado para un peso, o null si no se puede armar o no lleva barra conocida. */
export function discosPorLado(peso: number, tipo: TipoCarga, eq: EquipoDisponible): number[] | null {
  const barra = tipo === 'barra' ? eq.barraKg : tipo === 'barraz' ? eq.barraZKg : null;
  if (barra === null) return null;
  return combinacionesPorLado(eq.discos).get(Math.round((peso - barra) * 50)) ?? null;
}

export const subir = (peso: number, pesos: number[]) => pesos.find((p) => p > peso + EPS) ?? peso;
export const bajar = (peso: number, pesos: number[]) => pesos.findLast((p) => p < peso - EPS) ?? peso;
/** El peso armable más alto que no pasa del pedido. */
export const redondearAbajo = (peso: number, pesos: number[]) => pesos.findLast((p) => p <= peso + EPS) ?? pesos[0];
export const masCercano = (peso: number, pesos: number[]) =>
  pesos.reduce((a, b) => (Math.abs(b - peso) < Math.abs(a - peso) ? b : a), pesos[0]);
