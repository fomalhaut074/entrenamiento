// Todo lo que puede pasar durante una sesión.
// `reducir` recibe el estado y una acción, y devuelve un estado nuevo sin tocar el anterior.
// Así cada regla se prueba sin abrir la app y la pantalla solo dibuja el resultado.
import reglas from '../config/reglas.json';
import { armable, pesosPosibles, redondearAbajo } from './discos';
import type { Borrador, Ejercicio, EjercicioDeSesion, EquipoDisponible, EstadoSesion, MasDatos, Navegacion, ObjetivoSerie, Serie } from './tipos';
import { comoPlan } from './variantes';

export type Accion =
  | { tipo: 'borrador'; cambio: Partial<Borrador> }
  | { tipo: 'guardar'; id: string; ahora: number; pesoCorporal: number | null }
  | { tipo: 'deshacer' }
  | { tipo: 'siguiente'; ahora: number }
  | { tipo: 'ir'; ejId: string; ahora: number }
  | { tipo: 'volver'; ahora: number }
  | { tipo: 'descanso'; segundos: number; ahora: number }
  | { tipo: 'fijarSeries'; ejId: string; n: number }
  | { tipo: 'motivo'; ejId: string; motivo: string }
  | { tipo: 'resto'; ejId: string; resto: boolean }
  | { tipo: 'cortar'; ejId: string; motivo?: string; ahora: number; avanzar: boolean }
  | { tipo: 'unaMas'; ejId: string; motivo: string; ahora: number }
  | { tipo: 'terminar'; motivo: string; ahora: number }
  | { tipo: 'sustituir'; ejId: string; nuevoId: string; ejercicio: Ejercicio; objetivos: ObjetivoSerie[]; antes: string; aviso: string; motivo: string; ahora: number; familia?: string }
  /** Corrige con qué se hizo un ejercicio ya registrado; las series se quedan. */
  | { tipo: 'corregirVariante'; ejId: string; ejercicio: Ejercicio; familia?: string }
  | { tipo: 'agregar'; id: string; ids: string[]; ejercicio: Ejercicio; series: number; reps: number; peso: number; rir: number; hecho: boolean; alternarCon: string | null; antes: string; pesoCorporal: number | null; ahora: number }
  | { tipo: 'separar'; ejId: string }
  | { tipo: 'emparejar'; a: string; b: string }
  | { tipo: 'equipo'; cambio: Partial<EquipoDisponible> }
  | { tipo: 'editarSerie'; id: string; cambio: Partial<Pick<Serie, 'carga' | 'cantidad' | 'rir'>> }
  | { tipo: 'borrarSerie'; id: string }
  | { tipo: 'cierre'; pesadez?: number | null; nota?: string }
  | { tipo: 'cerrar'; ahora: number };

export const navInicial: Navegacion = {
  modo: 'registrar', ejId: null, regresoId: null, borradores: {}, descansoFin: null, descansoTotal: 1, empezoEn: null, finEn: null
};

export const sinMas: MasDatos = { fallo: false, articulacion: '', dolor: null, nota: '' };

// ---- Consultas ----
export const ejercicio = (s: EstadoSesion, id: string | null) => s.ejercicios.find((e) => e.id === id);
export const seriesDeEj = (s: EstadoSesion, id: string) => s.series.filter((x) => x.ejercicioSesionId === id);
export const hechas = (s: EstadoSesion, id: string) => seriesDeEj(s, id).length;
export const faltan = (s: EstadoSesion, id: string) => (ejercicio(s, id)?.seriesHoy ?? 0) - hechas(s, id);
export const totalHoy = (s: EstadoSesion) => s.ejercicios.reduce((n, e) => n + e.seriesHoy, 0);
const enVivo = (s: EstadoSesion) => s.series.filter((x) => !x.deUnaVez);
const ultimaViva = (s: EstadoSesion) => enVivo(s).at(-1);
export const restante = (nav: Navegacion, ahora: number) =>
  nav.descansoFin === null ? 0 : Math.max(0, Math.ceil((nav.descansoFin - ahora) / 1000));

/** La pareja, solo si todavía le faltan series. */
export function parejaActiva(s: EstadoSesion, id: string) {
  const p = ejercicio(s, ejercicio(s, id)?.parejaId ?? null);
  return p && faltan(s, p.id) > 0 ? p : null;
}

/** Qué ejercicio sigue: el que dejaste a medias, la pareja que toca o el primero pendiente. */
export function siguienteEj(s: EstadoSesion): string | null {
  const { regresoId } = s.sesion.nav;
  if (regresoId && faltan(s, regresoId) > 0) return regresoId;
  const ultimo = ultimaViva(s)?.ejercicioSesionId;
  for (const e of s.ejercicios) {
    const grupo = [e.id, e.parejaId].filter((id): id is string => !!id && faltan(s, id) > 0);
    if (!grupo.length) continue;
    if (grupo.length > 1 && ultimo && grupo.includes(ultimo)) return grupo.find((id) => id !== ultimo)!;
    return grupo.sort((a, b) => hechas(s, a) - hechas(s, b))[0];
  }
  return null;
}

/** Peso y repeticiones que aparecen puestos para la próxima serie. */
export function sugerencia(s: EstadoSesion, id: string): Borrador {
  const e = ejercicio(s, id)!;
  const borrador = s.sesion.nav.borradores[id];
  if (borrador) return borrador;
  const k = hechas(s, id);
  const o = objetivoDe(e, k);
  const ultima = seriesDeEj(s, id).filter((x) => !x.deUnaVez).at(-1);
  let peso = o.peso;
  if (ultima && !o.pesada) {
    // Sigue desde lo que levantaste hoy, no desde lo que se había calculado.
    peso = ultima.objetivo?.pesada
      ? redondearAbajo(ultima.carga * (1 - reglas.pesada.descuento), pesosPosibles(e.hecho.carga, s.sesion.equipo))
      : ultima.carga;
  }
  return { peso, reps: o.reps, rir: null };
}
/** Marca el peso que escribiste y que no sale con − y +. */
const siEscrito = (peso: number, e: Ejercicio, equipo: EquipoDisponible) =>
  armable(peso, pesosPosibles(e.carga, equipo)) ? {} : { escrito: true };
export const objetivoDe = (e: EjercicioDeSesion, k: number) => e.objetivos[Math.min(k, e.objetivos.length - 1)];

/** Primer ejercicio pendiente, ligero y sin pareja: ahí cabe uno agregado. */
export const huecoParaAlternar = (s: EstadoSesion) =>
  s.ejercicios.find((e) => faltan(s, e.id) > 0 && !e.hecho.pesado && !e.parejaId) ?? null;

export function estadoEj(s: EstadoSesion, e: EjercicioDeSesion): 'completo' | 'parcial' | 'omitido' | 'sustituido' | 'agregado' {
  const n = hechas(s, e.id);
  if (n === 0) return 'omitido';
  if (e.planeadoId === null) return 'agregado';
  if (!comoPlan(e)) return 'sustituido';
  return e.dividido || n < e.seriesPlan ? 'parcial' : 'completo';
}

export function descansoDe(s: EstadoSesion, e: EjercicioDeSesion, pesada: boolean): number {
  const d = reglas.descanso;
  if (pesada) return d.pesada;
  if (parejaActiva(s, e.id)) return d.pareja;
  return e.hecho.basico ? d.basico : d.aislamiento;
}

/** Minutos aproximados: cada serie más su descanso. */
export function minutosEstimados(ejs: Pick<EjercicioDeSesion, 'hecho' | 'objetivos' | 'seriesHoy' | 'parejaId'>[]): number {
  const seg = ejs.reduce((t, e) => t + e.seriesHoy * reglas.sesion.segundosPorSerie + Array.from({ length: e.seriesHoy }, (_, k) =>
    e.objetivos[k]?.pesada ? reglas.descanso.pesada : e.parejaId ? reglas.descanso.pareja : e.hecho.basico ? reglas.descanso.basico : reglas.descanso.aislamiento
  ).reduce((a, b) => a + b, 0), 0);
  return Math.max(5, Math.round(seg / 300) * 5);
}

// ---- Cambios ----
const conNav = (s: EstadoSesion, nav: Partial<Navegacion>): EstadoSesion =>
  ({ ...s, sesion: { ...s.sesion, nav: { ...s.sesion.nav, ...nav } } });
const conEj = (s: EstadoSesion, id: string, cambio: Partial<EjercicioDeSesion>): EstadoSesion =>
  ({ ...s, ejercicios: s.ejercicios.map((e) => (e.id === id ? { ...e, ...cambio } : e)) });
const numerar = (ejs: EjercicioDeSesion[]) => ejs.map((e, i) => (e.posicion === i ? e : { ...e, posicion: i }));
const sinClave = <T,>(o: Record<string, T>, k: string) => {
  const { [k]: _, ...resto } = o;
  return resto;
};
function insertar(s: EstadoSesion, nuevo: EjercicioDeSesion, despuesDe: string | null): EstadoSesion {
  const i = despuesDe ? s.ejercicios.findIndex((e) => e.id === despuesDe) + 1 : s.ejercicios.length;
  return { ...s, ejercicios: numerar([...s.ejercicios.slice(0, i), nuevo, ...s.ejercicios.slice(i)]) };
}
/** Una sesión ya respaldada que cambia necesita otro respaldo. */
const tocada = (s: EstadoSesion): EstadoSesion =>
  s.sesion.respaldada ? { ...s, sesion: { ...s.sesion, respaldada: false } } : s;

function abrir(s: EstadoSesion, ejId: string, ahora: number, nav: Partial<Navegacion> = {}): EstadoSesion {
  const { regresoId } = s.sesion.nav;
  return conNav(s, { modo: 'registrar', ejId, regresoId: regresoId === ejId ? null : regresoId, descansoFin: null, empezoEn: ahora, finEn: null, ...nav });
}
function avanzar(s: EstadoSesion, ahora: number): EstadoSesion {
  const { regresoId } = s.sesion.nav;
  if (regresoId && faltan(s, regresoId) <= 0) return avanzar(conNav(s, { regresoId: null }), ahora);
  const id = siguienteEj(s);
  return id ? abrir(s, id, ahora) : conNav(s, { modo: 'fin', regresoId: null, descansoFin: null, finEn: ahora });
}

export function empezar(s: EstadoSesion, ahora: number): EstadoSesion {
  const r = avanzar(s, ahora);
  return conNav(r, { empezoEn: null });
}

export function reducir(s: EstadoSesion, a: Accion): EstadoSesion {
  const nav = s.sesion.nav;
  switch (a.tipo) {
    case 'borrador': {
      if (!nav.ejId) return s;
      return conNav(s, { borradores: { ...nav.borradores, [nav.ejId]: { ...sugerencia(s, nav.ejId), ...a.cambio } } });
    }
    case 'guardar': {
      const e = ejercicio(s, nav.ejId);
      if (!e || nav.modo !== 'registrar') return s; // un doble toque no guarda dos veces
      const { peso, reps, rir, mas = sinMas } = sugerencia(s, e.id);
      if (rir === null) return s; // el RIR es lo único obligatorio
      const pareja = parejaActiva(s, e.id);
      const previa = ultimaViva(s);
      const objetivo = objetivoDe(e, hechas(s, e.id));
      const serie: Serie = {
        id: a.id, sesionId: s.sesion.id, ejercicioSesionId: e.id, ejercicioId: e.hecho.id, creada: a.ahora,
        carga: peso, ...siEscrito(peso, e.hecho, s.sesion.equipo), cantidad: reps, rir, tipo: mas.fallo ? 'fallo' : 'normal', objetivo,
        pesoCorporal: e.hecho.carga === 'lastre' && e.hecho.medida === 'reps' ? a.pesoCorporal : null,
        alternadoCon: pareja?.hecho.nombre ?? '',
        descansoS: previa && nav.empezoEn ? Math.max(0, Math.round((nav.empezoEn - previa.creada) / 1000)) : null,
        articulacion: mas.articulacion, dolor: mas.dolor, nota: mas.nota, deUnaVez: false
      };
      const aparte = nav.regresoId !== null && nav.regresoId !== e.id;
      let segundos = descansoDe(s, e, objetivo.pesada);
      if (aparte) segundos = Math.max(segundos, restante(nav, a.ahora));
      const r = { ...s, series: [...s.series, serie] };
      return conNav(tocada(r), {
        modo: 'descanso', borradores: sinClave(nav.borradores, e.id), empezoEn: null,
        descansoFin: a.ahora + segundos * 1000, descansoTotal: segundos
      });
    }
    case 'deshacer': {
      const u = s.series.at(-1);
      if (!u) return s;
      if (u.deUnaVez) {
        return tocada({
          ...s,
          series: s.series.filter((x) => x.ejercicioSesionId !== u.ejercicioSesionId),
          ejercicios: numerar(s.ejercicios.filter((e) => e.id !== u.ejercicioSesionId))
        });
      }
      let r: EstadoSesion = { ...s, series: s.series.slice(0, -1) };
      const e = ejercicio(r, u.ejercicioSesionId)!;
      r = conEj(r, e.id, { seriesHoy: Math.max(e.seriesHoy, hechas(s, e.id)) });
      return conNav(tocada(r), {
        modo: 'registrar', ejId: e.id, descansoFin: null, empezoEn: null, finEn: null,
        regresoId: nav.regresoId === e.id ? null : nav.regresoId,
        borradores: { ...nav.borradores, [e.id]: { peso: u.carga, reps: u.cantidad, rir: u.rir, mas: { fallo: u.tipo === 'fallo', articulacion: u.articulacion, dolor: u.dolor, nota: u.nota } } }
      });
    }
    case 'siguiente': return avanzar(s, a.ahora);
    case 'ir': {
      const destino = ejercicio(s, a.ejId);
      if (!destino) return s;
      if (nav.modo === 'registrar' && nav.ejId === a.ejId) return s;
      if (a.ejId === nav.regresoId) return reducir(s, { tipo: 'volver', ahora: a.ahora });
      const aqui = nav.modo === 'registrar' ? nav.ejId : nav.modo === 'descanso' ? siguienteEj(s) : null;
      // Congela lo que estabas viendo para encontrarlo igual al regresar.
      let r = s;
      if (nav.modo === 'registrar' && nav.ejId) {
        r = conNav(r, { borradores: { ...nav.borradores, [nav.ejId]: sugerencia(s, nav.ejId) } });
      }
      const n = hechas(r, destino.id);
      if (faltan(r, destino.id) <= 0) {
        r = conEj(r, destino.id, destino.seriesHoy === 0 ? { seriesHoy: Math.max(1, destino.seriesPlan), motivo: '' } : { seriesHoy: n + 1 });
      }
      const conReloj = nav.modo === 'descanso' || nav.regresoId !== null;
      return abrir(r, destino.id, a.ahora, {
        regresoId: nav.regresoId ?? (aqui && aqui !== destino.id ? aqui : null),
        descansoFin: conReloj ? nav.descansoFin : null
      });
    }
    case 'volver': {
      if (!nav.regresoId) return s;
      let r = s;
      if (nav.modo === 'registrar' && nav.ejId) {
        r = conNav(r, { borradores: { ...nav.borradores, [nav.ejId]: sugerencia(s, nav.ejId) } });
      }
      // Si el descanso sigue corriendo, regresa al descanso, no a la serie.
      const u = ultimaViva(r);
      if (restante(nav, a.ahora) > 0 && u) return conNav(r, { modo: 'descanso', ejId: u.ejercicioSesionId });
      return abrir(r, nav.regresoId, a.ahora);
    }
    case 'descanso': {
      const queda = Math.max(0, restante(nav, a.ahora) + a.segundos);
      return conNav(s, { descansoFin: a.ahora + queda * 1000, descansoTotal: Math.max(nav.descansoTotal, queda, 1) });
    }
    case 'fijarSeries': {
      const e = ejercicio(s, a.ejId);
      if (!e) return s;
      const n = Math.min(reglas.sesion.maximoSeries, Math.max(hechas(s, e.id), a.n));
      return conEj(s, e.id, { seriesHoy: n, motivo: '', resto: !!e.resto && n !== e.seriesPlan });
    }
    case 'motivo': return conEj(s, a.ejId, { motivo: a.motivo });
    case 'resto': return conEj(s, a.ejId, { resto: a.resto });
    case 'cortar': {
      // Lo que recortas hoy no pasa solo al plan: si quieres dejarlo, lo eliges al cerrar.
      const r = conEj(s, a.ejId, { seriesHoy: hechas(s, a.ejId), motivo: a.motivo ?? '', resto: false });
      return a.avanzar ? avanzar(r, a.ahora) : r;
    }
    case 'unaMas': {
      const r = conEj(s, a.ejId, { seriesHoy: hechas(s, a.ejId) + 1, motivo: a.motivo });
      return abrir(r, a.ejId, a.ahora);
    }
    case 'terminar': {
      const ejercicios = s.ejercicios.map((e) =>
        faltan(s, e.id) > 0 ? { ...e, seriesHoy: hechas(s, e.id), motivo: a.motivo || e.motivo, resto: false } : e);
      return conNav({ ...s, ejercicios }, { modo: 'fin', regresoId: null, descansoFin: null, finEn: a.ahora });
    }
    case 'sustituir': {
      const e = ejercicio(s, a.ejId);
      if (!e) return s;
      const n = hechas(s, e.id);
      const datos = { hecho: a.ejercicio, objetivos: a.objetivos, antes: a.antes, aviso: a.aviso, ...(a.familia && { planeadoFamilia: a.familia }) };
      // Pasar de barra a mancuernas no es sustituir: las dos partes son el mismo ejercicio.
      // (Una sesión abierta antes de que hubiera variantes no trae la familia en su copia.)
      const familia = e.hecho.familia ?? (e.planeadoId === e.hecho.id ? a.familia : undefined);
      const variante = !!familia && familia === a.ejercicio.familia;
      if (n === 0) {
        const motivo = variante ? e.motivo : comoPlan({ ...e, ...datos }) ? '' : a.motivo;
        // Si regresas a la variante con la que empezaste, las series que faltan vuelven a su fila.
        const previa = e.partido ? s.ejercicios.find((x) => x.id !== e.id && x.partido === e.partido && x.hecho.id === a.ejercicio.id) : undefined;
        if (previa) {
          const juntas = s.ejercicios.filter((x) => x.partido === e.partido).length > 2;
          let r = conEj(s, previa.id, { seriesHoy: previa.seriesHoy + e.seriesHoy, seriesPlan: previa.seriesPlan + e.seriesPlan, parejaId: e.parejaId, partido: juntas ? e.partido : undefined });
          if (e.parejaId) r = conEj(r, e.parejaId, { parejaId: previa.id });
          r = { ...r, ejercicios: numerar(r.ejercicios.filter((x) => x.id !== e.id)) };
          return conNav(r, { ejId: nav.ejId === e.id ? previa.id : nav.ejId, borradores: sinClave(nav.borradores, e.id), regresoId: nav.regresoId === e.id ? previa.id : nav.regresoId });
        }
        return conNav(conEj(s, e.id, { ...datos, motivo }), { borradores: sinClave(nav.borradores, e.id) });
      }
      // Ya habías hecho una parte: esas series se quedan con su ejercicio y el resto pasa al nuevo.
      const resto = Math.max(1, e.seriesHoy - n);
      const nuevo: EjercicioDeSesion = {
        ...e, ...datos, id: a.nuevoId, seriesPlan: Math.max(0, e.seriesPlan - n), seriesHoy: resto, motivo: variante ? e.motivo : a.motivo, dividido: false, resto: false,
        ...(variante && { partido: e.partido ?? e.id })
      };
      let r = conEj(s, e.id, {
        seriesHoy: n, seriesPlan: Math.min(n, e.seriesPlan), parejaId: null, resto: false,
        ...(variante ? { partido: e.partido ?? e.id } : { motivo: a.motivo, dividido: true })
      });
      if (e.parejaId) r = conEj(r, e.parejaId, { parejaId: nuevo.id });
      r = insertar(r, nuevo, e.id);
      return conNav(r, { ejId: nuevo.id, borradores: sinClave(nav.borradores, e.id), regresoId: nav.regresoId === e.id ? nuevo.id : nav.regresoId });
    }
    case 'corregirVariante': {
      if (!ejercicio(s, a.ejId)) return s;
      const r = conEj(s, a.ejId, { hecho: a.ejercicio, ...(a.familia && { planeadoFamilia: a.familia }) });
      return tocada({ ...r, series: r.series.map((x) => (x.ejercicioSesionId === a.ejId ? { ...x, ejercicioId: a.ejercicio.id } : x)) });
    }
    case 'agregar': {
      const objetivo: ObjetivoSerie = { peso: a.peso, reps: a.reps, repsMin: a.reps, repsMax: a.reps, rirMin: a.rir, rirMax: a.rir, pesada: false };
      const alFinal = nav.modo === 'fin';
      const pareja = !a.hecho && a.alternarCon ? ejercicio(s, a.alternarCon) : null;
      const nuevo: EjercicioDeSesion = {
        id: a.id, sesionId: s.sesion.id, posicion: 0, planeadoId: null, planeadoNombre: null, hecho: a.ejercicio,
        seriesPlan: 0, seriesHoy: a.series, objetivos: Array(a.series).fill(objetivo),
        motivo: alFinal ? 'Agregado al final' : 'Agregado durante la sesión',
        parejaId: pareja?.id ?? null, dividido: false, antes: a.antes, aviso: ''
      };
      let r = insertar(s, nuevo, pareja?.id ?? null);
      if (pareja) r = conEj(r, pareja.id, { parejaId: nuevo.id });
      if (a.hecho) {
        const series = Array.from({ length: a.series }, (_, k): Serie => ({
          id: a.ids[k], sesionId: s.sesion.id, ejercicioSesionId: a.id, ejercicioId: a.ejercicio.id, creada: a.ahora + k,
          carga: a.peso, ...siEscrito(a.peso, a.ejercicio, s.sesion.equipo), cantidad: a.reps, rir: a.rir, tipo: 'normal', objetivo: null,
          pesoCorporal: a.ejercicio.carga === 'lastre' && a.ejercicio.medida === 'reps' ? a.pesoCorporal : null,
          alternadoCon: '', descansoS: null, articulacion: '', dolor: null, nota: '', deUnaVez: true
        }));
        return tocada({ ...r, series: [...r.series, ...series] });
      }
      return alFinal ? abrir(r, a.id, a.ahora) : r;
    }
    case 'separar': {
      const otro = ejercicio(s, a.ejId)?.parejaId;
      const r = conEj(s, a.ejId, { parejaId: null });
      return otro ? conEj(r, otro, { parejaId: null }) : r;
    }
    case 'emparejar': {
      const r = conEj(conEj(s, a.a, { parejaId: a.b }), a.b, { parejaId: a.a });
      const b = ejercicio(r, a.b)!;
      const sin = r.ejercicios.filter((e) => e.id !== a.b);
      const i = sin.findIndex((e) => e.id === a.a) + 1;
      return { ...r, ejercicios: numerar([...sin.slice(0, i), b, ...sin.slice(i)]) };
    }
    case 'equipo': {
      // Cambió lo que hay en el gimnasio: los pesos pendientes pasan al más cercano que se pueda armar.
      const equipo = { ...s.sesion.equipo, ...a.cambio };
      // Un peso que ya no salía con el equipo anterior lo escribiste tú: ese se queda.
      const bajarA = (e: EjercicioDeSesion, p: number) =>
        armable(p, pesosPosibles(e.hecho.carga, s.sesion.equipo)) ? redondearAbajo(p, pesosPosibles(e.hecho.carga, equipo)) : p;
      const ajustar = (id: string, p: number) => { const e = ejercicio(s, id); return e ? bajarA(e, p) : p; };
      const borradores = Object.fromEntries(Object.entries(nav.borradores).map(([id, b]) => [id, { ...b, peso: ajustar(id, b.peso) }]));
      const ejercicios = s.ejercicios.map((e) => ({ ...e, objetivos: e.objetivos.map((o) => ({ ...o, peso: bajarA(e, o.peso) })) }));
      return { ...s, ejercicios, sesion: { ...s.sesion, equipo, nav: { ...nav, borradores } } };
    }
    case 'editarSerie':
      return tocada({
        ...s, series: s.series.map((x) => {
          if (x.id !== a.id) return x;
          const e = ejercicio(s, x.ejercicioSesionId);
          const { escrito: _, ...sin } = x;
          return a.cambio.carga === undefined || !e ? { ...x, ...a.cambio } : { ...sin, ...a.cambio, ...siEscrito(a.cambio.carga, e.hecho, s.sesion.equipo) };
        })
      });
    case 'borrarSerie': {
      const x = s.series.find((q) => q.id === a.id);
      if (!x) return s;
      const r = { ...s, series: s.series.filter((q) => q.id !== a.id) };
      return tocada(conEj(r, x.ejercicioSesionId, { seriesHoy: hechas(r, x.ejercicioSesionId) }));
    }
    case 'cierre':
      return tocada({ ...s, sesion: { ...s.sesion, ...(a.pesadez !== undefined && { pesadez: a.pesadez }), ...(a.nota !== undefined && { nota: a.nota }) } });
    case 'cerrar':
      if (s.sesion.estado === 'cerrada') return s;
      return { ...s, sesion: { ...s.sesion, estado: 'cerrada', fin: nav.finEn ?? s.series.at(-1)?.creada ?? a.ahora } };
  }
}
