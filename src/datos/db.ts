// La base de datos vive dentro del teléfono (IndexedDB). Dexie es una forma cómoda de usarla.
import Dexie, { type Table } from 'dexie';
import type {
  Bloque, Disco, Ejercicio, EjercicioDeSesion, Equipo, EstadoDiario, Gimnasio, MedidaCorporal, PrioridadMuscular, Recomendacion,
  Serie, Sesion, SesionPlaneada
} from '../motor/tipos';
import * as semilla from './semilla';

class BaseDeDatos extends Dexie {
  ejercicios!: Table<Ejercicio, string>;
  equipos!: Table<Equipo, string>;
  discos!: Table<Disco, number>;
  gimnasios!: Table<Gimnasio, string>;
  bloques!: Table<Bloque, string>;
  prioridades!: Table<PrioridadMuscular, string>;
  sesionesPlaneadas!: Table<SesionPlaneada, string>;
  sesiones!: Table<Sesion, string>;
  ejerciciosSesion!: Table<EjercicioDeSesion, string>;
  series!: Table<Serie, string>;
  estadosDiarios!: Table<EstadoDiario, string>;
  medidas!: Table<MedidaCorporal, string>;
  recomendaciones!: Table<Recomendacion, string>;
  ajustes!: Table<{ clave: string; valor: unknown }, string>;

  constructor(nombre: string) {
    super(nombre);
    // Migraciones: para cambiar las tablas se agrega version(2).stores(...).upgrade(...).
    // Nunca se edita una versión ya publicada: así los teléfonos con datos viejos se actualizan solos.
    this.version(1).stores({
      ejercicios: 'id, musculo',
      equipos: 'id',
      discos: 'kg',
      gimnasios: 'id',
      bloques: 'id, orden',
      prioridades: 'id, bloqueId',
      sesionesPlaneadas: 'id, bloqueId',
      sesiones: 'id, estado, inicio, bloqueId',
      ejerciciosSesion: 'id, sesionId',
      series: 'id, sesionId, ejercicioId, creada',
      estadosDiarios: 'fecha',
      medidas: 'fecha',
      recomendaciones: 'id, fecha',
      ajustes: 'clave'
    });
    // Solo corre una vez, cuando la base se crea.
    this.on('populate', async () => {
      await this.ejercicios.bulkAdd(semilla.ejercicios);
      await this.equipos.bulkAdd(semilla.equipos);
      await this.discos.bulkAdd(semilla.discos);
      await this.gimnasios.bulkAdd(semilla.gimnasios);
      await this.bloques.bulkAdd(semilla.bloques);
      await this.prioridades.bulkAdd(semilla.prioridades);
      await this.sesionesPlaneadas.bulkAdd(semilla.sesionesPlaneadas);
      await this.ajustes.bulkAdd([
        { clave: 'inicioPlan', valor: semilla.inicioPlan },
        { clave: 'gimnasioId', valor: 'principal' }
      ]);
    });
  }
}

// Los datos inventados viven en otra base, así nunca se mezclan con los tuyos.
// La marca está en sessionStorage: desaparece al cerrar la app y al volver a abrirla ves tus datos.
const BASE_PRUEBA = 'entrenamiento-prueba';
const memoriaPestana = typeof window === 'undefined' ? null : window.sessionStorage;
export const enPrueba = memoriaPestana?.getItem('prueba') === '1';
export function cambiarPrueba(activa: boolean) {
  if (activa) memoriaPestana?.setItem('prueba', '1'); else memoriaPestana?.removeItem('prueba');
  location.hash = activa ? '#/progreso' : '#/';
  location.reload();
}
if (memoriaPestana && !enPrueba) void Dexie.exists(BASE_PRUEBA).then(async (hay) => { if (hay) await Dexie.delete(BASE_PRUEBA); });

export const db = new BaseDeDatos(enPrueba ? BASE_PRUEBA : 'entrenamiento');
export const ajuste = async <T,>(clave: string): Promise<T | undefined> => (await db.ajustes.get(clave))?.valor as T | undefined;
export const guardarAjuste = (clave: string, valor: unknown) => db.ajustes.put({ clave, valor });
