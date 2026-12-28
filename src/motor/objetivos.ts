// Con qué peso, repeticiones y RIR empieza cada serie.
import reglas from '../config/reglas.json';
import { redondearAbajo } from './discos';
import { num } from './formato';
import type { Bloque, Ejercicio, EjercicioPlaneado, Marca, ObjetivoSerie, Serie } from './tipos';
import { faseDe } from './plan';

export const PRIMERA_VEZ = 'Primera vez: escribe el peso o ajústalo con − y +.';

/** 1RM estimado. Solo es confiable con 8 repeticiones o menos y RIR de 3 o menos. */
export function unRM(peso: number, reps: number, rir: number): number | null {
  if (reps < 1 || reps > reglas.unRM.repsMax || rir > reglas.unRM.rirMax) return null;
  return calcular1RM(peso, reps, rir);
}
const calcular1RM = (peso: number, reps: number, rir: number) => peso * (1 + (reps + rir) / 30);
const pesoPara = (rm: number, reps: number, rir: number) => rm / (1 + (reps + rir) / 30);

/** Rango de RIR previsto según el tipo de bloque, la semana y el ejercicio. */
export function rirPrevisto(b: Bloque, semana: number, e: Ejercicio, repsMax: number): [number, number] {
  const r = reglas.rir;
  const par = (x: number[]): [number, number] => [x[0], x[1]];
  if (faseDe(b, semana) === 'descarga') return par(r.descarga);
  if (b.tipo === 'mantenimiento') return par(r.mantenimiento);
  if (b.tipo === 'fuerza') return par(e.pesado && repsMax <= 6 ? r.fuerza.ligera : r.fuerza.accesorio);
  const trabajo = b.semanas >= reglas.descarga.semanasMinimas ? b.semanas - 1 : b.semanas;
  const tabla = e.basico ? r.hipertrofia.basico : r.hipertrofia.aislamiento;
  return par(tabla[Math.min(tabla.length - 1, Math.floor(((semana - 1) * tabla.length) / trabajo))]);
}

/** Series de una sesión anterior del mismo ejercicio; la más reciente va primero. */
export type Historial = Serie[][];

interface Contexto {
  ejercicio: Ejercicio;
  bloque: Bloque;
  semana: number;
  series: number;
  /** Pesos que se pueden armar hoy, de menor a mayor. */
  pesos: number[];
  /** Sin sesiones de descarga. */
  historial: Historial;
  marca?: Marca;
  pesoCorporal?: number | null;
}

const mismoRango = (s: Serie, min: number, max: number) =>
  !!s.objetivo && !s.objetivo.pesada && s.objetivo.repsMin === min && s.objetivo.repsMax === max;

export function calcularObjetivos(item: EjercicioPlaneado, c: Contexto): { objetivos: ObjetivoSerie[]; aviso: string } {
  const { ejercicio, bloque, semana, pesos, historial } = c;
  const descarga = faseDe(bloque, semana) === 'descarga';
  const [rirMin, rirMax] = rirPrevisto(bloque, semana, ejercicio, item.repsMax);
  const cuerpo = ejercicio.carga === 'lastre' ? c.pesoCorporal ?? 0 : 0;
  const factor = descarga ? reglas.descarga.peso : 1;
  let aviso = '';

  /** Un peso que escribiste se repite exacto; los demás bajan al que se pueda armar hoy. */
  const respetar = (peso: number, previas: Serie[]) =>
    previas.some((s) => s.escrito && s.carga === peso) ? peso : redondearAbajo(peso, pesos);

  // Punto de partida cuando no hay registros con estas mismas repeticiones.
  const estimar = (reps: number, rir: number): number | null => {
    const previas = historial[0]?.filter((s) => s.cantidad > 0) ?? [];
    if (previas.length && ejercicio.medida === 'reps') {
      const rm = Math.max(...previas.map((s) => calcular1RM(s.carga + cuerpo, s.cantidad, s.rir)));
      return redondearAbajo(Math.max(pesos[0], pesoPara(rm, reps, rir) - cuerpo), pesos);
    }
    if (previas.length) return previas[0].carga;
    if (!c.marca) return null;
    const rm = calcular1RM(c.marca.peso, c.marca.reps, 0) * reglas.inicio.factorMarcas;
    return redondearAbajo(pesoPara(rm, reps, rir), pesos);
  };

  /** Progresión doble: al llenar el rango con el RIR previsto, sube el salto mínimo. */
  const progresar = (previas: Serie[], max: number, rir: number): { peso: number; subio: boolean; sumarReps: boolean } => {
    const peso = Math.max(...previas.map((s) => s.carga));
    const lleno = previas.every((s) => s.cantidad >= max && s.rir >= rir);
    // De 15.9 a 16 no es subir: el siguiente peso tiene que notarse.
    const desde = respetar(peso, previas), minimo = desde * (1 + reglas.progresion.saltoMinimo);
    const siguiente = pesos.find((p) => p > desde && (p >= minimo || !previas.some((s) => s.escrito))) ?? peso;
    if (!lleno || siguiente <= peso) return { peso, subio: false, sumarReps: false };
    // Un salto grande cuesta demasiado: antes conviene pasar del tope de repeticiones.
    const grande = (siguiente - peso) / (peso + cuerpo || 1) > reglas.progresion.saltoMaximo;
    const yaSumo = previas.every((s) => s.cantidad >= max + 2);
    if (grande && !yaSumo && ejercicio.medida === 'reps') return { peso, subio: false, sumarReps: true };
    return { peso: siguiente, subio: true, sumarReps: false };
  };

  const objetivos: ObjetivoSerie[] = [];

  if (item.pesada && !descarga) {
    const rir = reglas.pesada.rir;
    const escalon = bloque.escaleraPesada ? reglas.pesada.escalera[Math.min(semana, reglas.pesada.escalera.length) - 1] : null;
    const min = escalon ?? item.pesada[0];
    const max = escalon ?? item.pesada[1];
    const previa = historial.flat().find((s) => s.objetivo?.pesada);
    let peso: number | null;
    if (previa && previa.objetivo!.repsMax === max) {
      const p = progresar([previa], max, rir);
      peso = p.peso;
      if (p.subio) aviso = `Sube a ${num(p.peso)} kg: la vez pasada llegaste al tope con el RIR previsto.`;
    } else if (previa) {
      const rm = calcular1RM(previa.carga + cuerpo, Math.max(1, previa.cantidad), previa.rir);
      peso = redondearAbajo(pesoPara(rm, max, rir) - cuerpo, pesos);
      aviso = `Hoy la pesada es de ${max}: el peso sale de tu última serie pesada.`;
    } else peso = estimar(max, rir);
    if (peso === null) { peso = pesos[0]; aviso = PRIMERA_VEZ; }
    objetivos.push({ peso, reps: max, repsMin: min, repsMax: max, rirMin: rir, rirMax: rir, pesada: true });
  }

  const faltan = Math.max(0, c.series - objetivos.length);
  const iguales = historial.map((h) => h.filter((s) => mismoRango(s, item.repsMin, item.repsMax))).find((h) => h.length) ?? [];
  const medio = ejercicio.medida === 'reps' ? Math.floor((item.repsMin + item.repsMax) / 2) : item.repsMin;
  let peso: number | null;
  let exacto = false;
  let repsDe = (_: number) => medio;

  if (objetivos.length) {
    // Series ligeras: 10 % menos que la pesada de hoy.
    peso = redondearAbajo(objetivos[0].peso * (1 - reglas.pesada.descuento), pesos);
    repsDe = () => item.repsMax;
  } else if (iguales.length) {
    const p = progresar(iguales, item.repsMax, rirMin);
    peso = p.subio ? p.peso : respetar(p.peso, iguales);
    exacto = !descarga;
    if (p.subio && !descarga) {
      aviso = `Sube a ${num(p.peso)} kg: la vez pasada llegaste al tope en todas las series.`;
      repsDe = () => item.repsMin;
    } else {
      if (descarga) peso = Math.max(...iguales.map((s) => s.carga));
      if (p.sumarReps && !descarga) aviso = 'El siguiente peso es un salto de más de 5 %: suma repeticiones antes de subir.';
      const tope = p.sumarReps ? item.repsMax + 2 : item.repsMax;
      repsDe = (k) => Math.min(tope, Math.max(item.repsMin, (iguales[Math.min(k, iguales.length - 1)]?.cantidad ?? medio) + (p.sumarReps ? 1 : 0)));
    }
  } else {
    peso = estimar(medio, rirMax);
    exacto = !descarga && ejercicio.medida !== 'reps' && !!historial[0]?.some((s) => s.escrito && s.carga === peso);
  }
  if (peso === null) { peso = pesos[0]; aviso = PRIMERA_VEZ; }
  if (!exacto) peso = redondearAbajo(objetivos.length ? peso : peso * factor, pesos);
  if (descarga) aviso = 'Semana de descarga: la mitad de las series y 10 % menos peso.';
  for (let k = 0; k < faltan; k++) {
    objetivos.push({ peso, reps: repsDe(k), repsMin: item.repsMin, repsMax: item.repsMax, rirMin, rirMax, pesada: false });
  }
  return { objetivos, aviso };
}
