// "Solo hoy" o "El resto del bloque": sale al cambiar series y al cerrar la sesión.
import { minuscula, num, series as nSeries } from '../motor/formato';
import { avisosDeVolumen, semanaLibre, seriesAlResto, volumenDeSemana, type Resto } from '../motor/planear';
import type { BloqueCompleto, Ejercicio, EjercicioDeSesion, Sesion } from '../motor/tipos';
import { comoPlan } from '../motor/variantes';
import { Opciones } from './ui';

export interface DatosResto { bloque: BloqueCompleto; dia: string; sesiones: Pick<Sesion, 'bloqueId' | 'semana' | 'dia'>[]; catalogo: Map<string, Ejercicio>; sinSubida: boolean }

/** Solo para ejercicios del plan, con cualquier variante pero una sola: un sustituto o un agregado no tiene series en el plan que cambiar. */
export function restoDe(e: EjercicioDeSesion, n: number, d: DatosResto): Resto | null {
  if (!e.planeadoId || !comoPlan(e) || e.dividido || e.partido || n === e.seriesPlan) return null;
  return seriesAlResto(d.bloque, d.dia, e.planeadoId, semanaLibre(d.sesiones, d.bloque.id, d.dia), n, d.sinSubida);
}

export function HastaCuando({ e, n, d, elegir }: { e: EjercicioDeSesion; n: number; d: DatosResto; elegir: (resto: boolean) => void }) {
  const r = restoDe(e, n, d);
  if (!r) return null;
  if (r.tipo === 'igual') return <p className="nota">Desde la semana {r.desde} el plan ya pide {nSeries(r.series)}: no hace falta cambiarlo.</p>;
  const m = e.hecho.musculo;
  const volumen = (b: BloqueCompleto) => num(volumenDeSemana(b, r.desde, d.catalogo, d.sinSubida)[m] ?? 0);
  const semanas = r.desde === r.hasta ? `En la semana ${r.hasta}` : `De la semana ${r.desde} a la ${r.hasta}`;
  return (
    <div className="grupo chico">
      <div className="pregunta">¿Hasta cuándo?</div>
      <Opciones etiqueta={`Hasta cuándo, ${minuscula(e.hecho.nombre)}`} columnas={2} valor={!!e.resto} elegir={elegir} opciones={[{ valor: false, texto: 'Solo hoy' }, { valor: true, texto: 'El resto del bloque' }]} />
      {e.resto && <>
        <p>{semanas}, el día {r.dia} pedirá {nSeries(r.series)} en vez de {r.antes}. {r.descarga !== null ? `La descarga queda en ${r.descarga} y los` : 'Los'} demás bloques no cambian.</p>
        <p className="fuerte">Tu semana queda en {volumen(r.bloque)} series de {m} en vez de {volumen(d.bloque)}.</p>
        {avisosDeVolumen(d.bloque, r.bloque, d.catalogo).map((t) => <p key={t} className="nota alerta">{t}</p>)}
      </>}
    </div>
  );
}
