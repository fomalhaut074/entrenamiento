// Volumen de la semana del plan: lo previsto, lo hecho y cómo terminará si cumples lo que falta.
import { diasDe, volumenDelDia } from './plan';
import { hechas } from './sesion';
import type { BloqueCompleto, Ejercicio, EstadoSesion, Volumen } from './tipos';
import { juntar, volumenDe } from './volumen';

export const volumenHecho = (s: EstadoSesion): Volumen =>
  volumenDe(s.ejercicios.map((e) => ({ ejercicio: e.hecho, series: hechas(s, e.id) })));
const volumenPrevistoHoy = (s: EstadoSesion): Volumen =>
  volumenDe(s.ejercicios.map((e) => ({ ejercicio: e.hecho, series: e.seriesHoy })));

export function volumenSemana(bloque: BloqueCompleto, semana: number, sesiones: EstadoSesion[], catalogo: Map<string, Ejercicio>, sinSubida: boolean) {
  let plan: Volumen = {}, hecho: Volumen = {}, proyectado: Volumen = {};
  for (const { dia } of diasDe(bloque, semana)) {
    const previsto = volumenDelDia(bloque, dia, semana, catalogo, sinSubida);
    const s = sesiones.find((x) => x.sesion.bloqueId === bloque.id && x.sesion.semana === semana && x.sesion.dia === dia);
    plan = juntar(plan, previsto);
    if (s) hecho = juntar(hecho, volumenHecho(s));
    proyectado = juntar(proyectado, !s ? previsto : s.sesion.estado === 'abierta' ? volumenPrevistoHoy(s) : volumenHecho(s));
  }
  return { plan, hecho, proyectado };
}
