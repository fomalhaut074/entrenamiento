// Los "tipos" describen la forma de los datos. TypeScript avisa antes de ejecutar
// la app si alguna parte usa un dato que no existe o lo escribe mal.

export type Dia = string; // 'A', 'B', 'C'
export type TipoCarga = 'barra' | 'barraz' | 'mancuerna' | 'polea' | 'maquina' | 'lastre';
export type Medida = 'reps' | 'metros' | 'segundos';
export type TipoBloque = 'hipertrofia' | 'fuerza' | 'mantenimiento';
export type Fase = 'regreso' | 'normal' | 'descarga';
export type Nivel = 'alta' | 'media' | 'mantener' | 'ninguno';
export type Volumen = Record<string, number>;

export interface Ejercicio {
  id: string;
  nombre: string;
  musculo: string;
  indirectos: string[];
  equipo: string[];
  carga: TipoCarga;
  medida: Medida;
  patron: string;
  basico: boolean;
  /** Básico con barra que cansa: no se propone alternarlo. */
  pesado: boolean;
  /** Series, mínimo y máximo de repeticiones cuando no viene del plan. */
  base: [number, number, number];
  /** Ejercicios que son el mismo hecho con otra cosa (barra, mancuernas, máquina) comparten familia. */
  familia?: string;
  /** Lo que dice su botón: "Barra", "Mancuernas". */
  variante?: string;
  /** Con cuál de su familia empieza, si no es él mismo. */
  primera?: string;
  /** Lo agregaste tú: se puede borrar. */
  propio?: boolean;
}

export interface Equipo { id: string; nombre: string }
export interface Disco { kg: number; pares: number }

export interface Saltos { mancuerna: number; barraz: number; polea: number; maquina: number; lastre: number }

/** Lo que hay para entrenar: un gimnasio guardado o el equipo de una sesión. */
export interface EquipoDisponible {
  equipos: string[];
  discos: Disco[];
  barraKg: number;
  /** null mientras no sepas cuánto pesa la barra Z. */
  barraZKg: number | null;
  saltos: Saltos;
}

export interface Gimnasio extends EquipoDisponible { id: string; nombre: string }

export interface Bloque {
  id: string;
  orden: number;
  nombre: string;
  tipo: TipoBloque;
  semanas: number;
  comida: string;
  /** Series fraccionarias por semana: [inicio, final]. */
  metas: Record<string, [number, number]>;
  /** En el bloque de brazos la serie pesada baja de 5 a 4 y a 3 repeticiones. */
  escaleraPesada: boolean;
  /** El reparto que no está en uso (full body o torso, pierna, full), con tus ajustes, para poder regresar. */
  guardados?: Record<string, RecetaDia[]>;
}

export interface RecetaDia { dia: Dia; ejercicios: EjercicioPlaneado[] }

export interface PrioridadMuscular { id: string; bloqueId: string; musculo: string; nivel: Nivel }

export interface EjercicioPlaneado {
  ejercicioId: string;
  seriesInicio: number;
  seriesFin: number;
  repsMin: number;
  repsMax: number;
  /** Rango de la única serie pesada; null si no lleva. */
  pesada: [number, number] | null;
  alternaCon: string | null;
  /** Series fijas en la descarga; sin esto son la mitad. */
  descarga?: number;
}

export interface SesionPlaneada {
  id: string;
  bloqueId: string;
  dia: Dia;
  /** Receta vigente. Para saber la de una semana concreta usa `diasDe` o `ejerciciosDe`. */
  ejercicios: EjercicioPlaneado[];
  /** Recetas anteriores, cada una hasta su semana: así editar el plan no cambia lo que ya hiciste. */
  previas?: { hasta: number; ejercicios: EjercicioPlaneado[]; reparto?: string }[];
  /** Id en repartos.json de la receta vigente; sin esto es full body. */
  reparto?: string;
  /** Primera y última semana del día, si se agregó o se quitó a medio bloque. */
  desde?: number;
  hasta?: number;
}

export interface BloqueCompleto extends Bloque { dias: SesionPlaneada[]; prioridades: Record<string, Nivel> }

export interface ObjetivoSerie {
  peso: number;
  /** Repeticiones que aparecen ya puestas. */
  reps: number;
  repsMin: number;
  repsMax: number;
  rirMin: number;
  rirMax: number;
  pesada: boolean;
}

export interface EjercicioDeSesion {
  id: string;
  sesionId: string;
  posicion: number;
  /** null cuando lo agregaste tú. */
  planeadoId: string | null;
  planeadoNombre: string | null;
  /** Familia del ejercicio del plan: hacerlo con otra variante no es sustituirlo. */
  planeadoFamilia?: string;
  /** Copia del ejercicio que se hace, para que el historial no cambie si editas el catálogo. */
  hecho: Ejercicio;
  seriesPlan: number;
  seriesHoy: number;
  objetivos: ObjetivoSerie[];
  motivo: string;
  parejaId: string | null;
  /** true si hiciste una parte y sustituiste el resto. */
  dividido: boolean;
  /** Lo hiciste con dos variantes el mismo día: las filas que comparten este id son un solo ejercicio. */
  partido?: string;
  /** Al cerrar la sesión, estas series pasan al resto del bloque. */
  resto?: boolean;
  antes: string;
  aviso: string;
}

export interface Serie {
  id: string;
  sesionId: string;
  ejercicioSesionId: string;
  ejercicioId: string;
  creada: number;
  /** Lo que muestra el botón de peso: kilos totales, por mancuerna o de lastre. */
  carga: number;
  /** Peso escrito a mano que no sale de los botones: se vuelve a sugerir tal cual, sin redondear. */
  escrito?: boolean;
  pesoCorporal: number | null;
  /** Repeticiones, metros o segundos, según la medida del ejercicio. */
  cantidad: number;
  rir: number;
  tipo: 'normal' | 'fallo';
  objetivo: ObjetivoSerie | null;
  alternadoCon: string;
  descansoS: number | null;
  articulacion: string;
  dolor: number | null;
  nota: string;
  /** Guardada con "Ya lo hice", sin medir descanso. */
  deUnaVez: boolean;
}

/** Datos opcionales de una serie. */
export interface MasDatos { fallo: boolean; articulacion: string; dolor: number | null; nota: string }
/** La serie que estás por guardar, con lo que ya elegiste. */
export interface Borrador { peso: number; reps: number; rir: number | null; mas?: MasDatos }

/** En qué punto de la sesión vas. Se guarda para poder cerrar la app y seguir. */
export interface Navegacion {
  modo: 'registrar' | 'descanso' | 'fin';
  ejId: string | null;
  regresoId: string | null;
  borradores: Record<string, Borrador>;
  descansoFin: number | null;
  descansoTotal: number;
  empezoEn: number | null;
  finEn: number | null;
}

export interface Sesion {
  id: string;
  estado: 'abierta' | 'cerrada' | 'saltada';
  bloqueId: string;
  bloque: string;
  semana: number;
  dia: Dia;
  /** Copia del reparto de ese día; sin esto es full body. */
  reparto?: string;
  fase: Fase;
  gimnasio: string;
  gimnasioId?: string;
  equipo: EquipoDisponible;
  inicio: number;
  fin: number | null;
  seriesPlaneadas: number;
  pesadez: number | null;
  nota: string;
  respaldada: boolean;
  nav: Navegacion;
}

export interface EstadoDiario {
  fecha: string;
  energia: number | null;
  cuerpo: number | null;
  bienestar: number | null;
  calma: number | null;
  ganas: number | null;
  sueno: number | null;
}

export interface MedidaCorporal { fecha: string; peso: number | null; cintura: number | null; brazo: number | null }

export interface Recomendacion {
  id: string;
  fecha: string;
  regla: string;
  datos: string;
  propuesta: string;
  decision: 'aceptada' | 'modificada' | 'rechazada' | null;
  fechaDecision: string | null;
}

export interface Marca { peso: number; reps: number }
export interface EstadoSesion { sesion: Sesion; ejercicios: EjercicioDeSesion[]; series: Serie[] }
