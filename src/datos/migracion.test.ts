// Un teléfono con la versión anterior: al abrir la nueva, sus registros quedan igual y llegan las variantes.
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it } from 'vitest';
import { ejercicios, gimnasios, sesionesPlaneadas } from './semilla';

it('pasa de la versión 1 a la 2 sin tocar registros', async () => {
  const vieja = new Dexie('entrenamiento');
  vieja.version(1).stores({
    ejercicios: 'id, musculo', equipos: 'id', discos: 'kg', gimnasios: 'id', bloques: 'id, orden', prioridades: 'id, bloqueId', sesionesPlaneadas: 'id, bloqueId',
    sesiones: 'id, estado, inicio, bloqueId', ejerciciosSesion: 'id, sesionId', series: 'id, sesionId, ejercicioId, creada', estadosDiarios: 'fecha', medidas: 'fecha', recomendaciones: 'id, fecha', ajustes: 'clave'
  });
  const sinFamilia = ({ familia: _, variante: __, primera: ___, ...e }: (typeof ejercicios)[number]) => e;
  const antes = ['press-banca', 'press-militar', 'hip-thrust', 'shrugs'].map((id) => sinFamilia(ejercicios.find((e) => e.id === id)!));
  const equipo = { ...gimnasios[0], equipos: ['rack', 'mancuernas'] };
  const serie = { id: 'x', sesionId: 's', ejercicioSesionId: 'e', ejercicioId: 'press-militar', creada: 1, carga: 30, cantidad: 8, rir: 2 };
  await vieja.table('ejercicios').bulkAdd(antes);
  await vieja.table('equipos').add({ id: 'rack', nombre: 'Rack y barra' });
  await vieja.table('gimnasios').bulkAdd([equipo, { ...equipo, id: 'otro', equipos: [] }]);
  await vieja.table('sesiones').bulkAdd([{ id: 's', estado: 'cerrada', inicio: 1, bloqueId: 'b', equipo }, { id: 'a', estado: 'abierta', inicio: 2, bloqueId: 'b', equipo }]);
  await vieja.table('ejerciciosSesion').add({ id: 'e', sesionId: 's', hecho: antes[1] });
  await vieja.table('series').add(serie);
  await vieja.table('sesionesPlaneadas').bulkAdd(sesionesPlaneadas);
  vieja.close();

  const { db } = await import('./db');
  await db.open();
  expect(db.verno).toBe(2);
  expect(await db.series.toArray()).toEqual([serie]);
  expect(await db.ejerciciosSesion.get('e')).toEqual({ id: 'e', sesionId: 's', hecho: antes[1] });
  expect(await db.sesionesPlaneadas.count()).toBe(sesionesPlaneadas.length);
  expect(await db.ejercicios.get('press-banca')).toEqual(antes[0]);
  expect(await db.ejercicios.get('hip-thrust')).toMatchObject({ familia: 'hip-thrust', primera: 'hip-thrust-maquina' });
  expect(await db.ejercicios.get('shrugs-smith')).toMatchObject({ variante: 'Smith' });
  expect((await db.gimnasios.toArray()).map((g) => g.equipos)).toEqual([['maq-hip-thrust'], ['rack', 'mancuernas', 'maq-hip-thrust']]);
  expect((await db.sesiones.get('s'))!.equipo.equipos).toEqual(['rack', 'mancuernas']);
  expect((await db.sesiones.get('a'))!.equipo.equipos).toContain('maq-hip-thrust');
  expect((await db.equipos.toArray()).map((e) => e.id)).toContain('smith');
});
