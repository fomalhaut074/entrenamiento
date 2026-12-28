// Los cinco CSV. Otra persona (o una IA) debe entender tu progreso solo con ellos.
import { fechaISO, horaISO, num, rangoCSV, repartoCSV } from './formato';
import { estadoEj, seriesDeEj } from './sesion';
import { comoPlan } from './variantes';
import type { EstadoDiario, EstadoSesion, MedidaCorporal } from './tipos';

type Celda = string | number | null | undefined;

const celda = (v: Celda) => {
  const s = v === null || v === undefined ? '' : typeof v === 'number' ? num(v) : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** BOM al inicio: sin él, Excel muestra mal los acentos. */
export const aCSV = (columnas: string[], filas: Celda[][]) =>
  '\uFEFF' + [columnas, ...filas].map((f) => f.map(celda).join(',')).join('\r\n') + '\r\n';

export const COLUMNAS = {
  series: 'fecha,hora,sesion_id,bloque,semana,dia,gimnasio,ejercicio_id,ejercicio,orden,serie,tipo_serie,origen,alternado_con,peso_kg,lastre_kg,peso_corporal_kg,repeticiones,duracion_s,distancia_m,rir,reps_objetivo,rir_objetivo,descanso_s,articulacion,dolor,notas,musculo_directo,musculos_indirectos'.split(','),
  ejercicios_sesion: 'fecha,sesion_id,ejercicio_planeado_id,ejercicio_hecho_id,series_planeadas,series_hechas,estado,motivo'.split(','),
  sesiones: 'sesion_id,fecha,hora_inicio,hora_fin,minutos,bloque,semana,dia,gimnasio,series_planeadas,series_hechas,pesadez_mental,nota,reparto'.split(','),
  estado_diario: 'fecha,energia,cuerpo_recuperado,bienestar,calma,ganas,sueno_h'.split(','),
  medidas: 'fecha,peso_kg,cintura_cm,brazo_cm'.split(',')
};

export interface DatosCSV { sesiones: EstadoSesion[]; estados: EstadoDiario[]; medidas: MedidaCorporal[] }

/** Ejercicios en el orden en que de verdad se hicieron; los omitidos van al final. */
function enOrden(s: EstadoSesion) {
  const inicio = (id: string) => Math.min(...seriesDeEj(s, id).map((x) => x.creada));
  return [...s.ejercicios].sort((a, b) => {
    const x = inicio(a.id), y = inicio(b.id);
    return x === y ? a.posicion - b.posicion : x - y;
  });
}

export function generarCSV({ sesiones, estados, medidas }: DatosCSV): Record<keyof typeof COLUMNAS, string> {
  const listas = sesiones.filter((s) => s.sesion.estado !== 'abierta').sort((a, b) => a.sesion.inicio - b.sesion.inicio);
  const series: Celda[][] = [], ejs: Celda[][] = [], ses: Celda[][] = [];
  for (const s of listas) {
    const { sesion } = s;
    const fecha = fechaISO(sesion.inicio);
    const saltada = sesion.estado === 'saltada';
    ses.push([sesion.id, fecha, saltada ? '' : horaISO(sesion.inicio), sesion.fin && !saltada ? horaISO(sesion.fin) : '',
      sesion.fin && !saltada ? Math.round((sesion.fin - sesion.inicio) / 60000) : '', sesion.bloque, sesion.semana, sesion.dia,
      sesion.gimnasio, sesion.seriesPlaneadas, s.series.length, sesion.pesadez, saltada ? 'Día saltado' : sesion.nota, repartoCSV(sesion.reparto)]);
    enOrden(s).forEach((e, i) => {
      const mias = seriesDeEj(s, e.id);
      ejs.push([fecha, sesion.id, e.planeadoId, mias.length ? e.hecho.id : '', e.seriesPlan, mias.length, estadoEj(s, e), e.motivo]);
      mias.forEach((x, k) => {
        const { medida, carga } = e.hecho;
        const conLastre = carga === 'lastre';
        const origen = e.planeadoId === null ? 'agregado' : !comoPlan(e) ? 'sustituto' : k >= e.seriesPlan ? 'extra' : 'plan';
        const o = x.objetivo;
        series.push([fechaISO(x.creada), horaISO(x.creada), sesion.id, sesion.bloque, sesion.semana, sesion.dia, sesion.gimnasio,
          e.hecho.id, e.hecho.nombre, i + 1, k + 1, x.tipo, origen, x.alternadoCon,
          conLastre ? (x.pesoCorporal === null ? '' : x.pesoCorporal + x.carga) : x.carga, conLastre ? x.carga : '', x.pesoCorporal,
          medida === 'reps' ? x.cantidad : '', medida === 'segundos' ? x.cantidad : '', medida === 'metros' ? x.cantidad : '',
          x.rir, o ? rangoCSV(o.repsMin, o.repsMax) : '', o ? rangoCSV(o.rirMin, o.rirMax) : '', x.descansoS,
          x.articulacion, x.dolor, x.nota, e.hecho.musculo, e.hecho.indirectos.join('; ')]);
      });
    });
  }
  const porFecha = <T extends { fecha: string }>(l: T[]) => [...l].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  return {
    series: aCSV(COLUMNAS.series, series),
    ejercicios_sesion: aCSV(COLUMNAS.ejercicios_sesion, ejs),
    sesiones: aCSV(COLUMNAS.sesiones, ses),
    estado_diario: aCSV(COLUMNAS.estado_diario, porFecha(estados).map((e) => [e.fecha, e.energia, e.cuerpo, e.bienestar, e.calma, e.ganas, e.sueno])),
    medidas: aCSV(COLUMNAS.medidas, porFecha(medidas).map((m) => [m.fecha, m.peso, m.cintura, m.brazo]))
  };
}
