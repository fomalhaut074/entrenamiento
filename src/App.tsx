import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Esperando } from './componentes/Resguardo';
import { Antes } from './pantallas/Antes';
import { EditarBloque } from './pantallas/Bloque';
import { Bienvenida } from './pantallas/Bienvenida';
import { Cierre } from './pantallas/Cierre';
import { Gimnasio } from './pantallas/Gimnasio';
import { Inicio } from './pantallas/Inicio';
import { Plan } from './pantallas/Plan';
import { Sesion } from './pantallas/Sesion';
import { EditarEjercicio, Ejercicios } from './pantallas/Ejercicios';
import { Progreso } from './pantallas/Progreso';
import { cambiarPrueba, db, enPrueba } from './datos/db';
import { prepararPrueba } from './datos/inventados';

/** Cambia de pantalla con la parte de la dirección que va después de #. */
export const ir = (ruta: string, sinRegreso = false) => {
  if (sinRegreso) location.replace('#/' + ruta); else location.hash = '#/' + ruta;
};
const leer = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);

/** Prepara los datos inventados antes de mostrar nada, y deja claro en cada pantalla que no son tuyos. */
export function App() {
  const [lista, setLista] = useState(!enPrueba);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => { if (enPrueba) prepararPrueba().then(() => setLista(true), setError); }, []);
  if (error) throw error;
  if (!enPrueba) return <Pantallas />;
  return <><div className="prueba" role="status"><span>Datos inventados</span><button onClick={() => cambiarPrueba(false)}>Volver a los míos</button></div>{lista ? <Pantallas /> : <Esperando />}</>;
}

function Pantallas() {
  const [ruta, setRuta] = useState(leer);
  useEffect(() => {
    const cambiar = () => { setRuta(leer()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', cambiar);
    return () => window.removeEventListener('hashchange', cambiar);
  }, []);
  // undefined = todavía leyendo; null = primera vez.
  const marcas = useLiveQuery(async () => (await db.ajustes.get('marcas')) ?? null);
  if (marcas === undefined) return <Esperando />;
  if (marcas === null) return <Bienvenida />;
  const [pantalla, dato = ''] = ruta;
  switch (pantalla) {
    case 'antes': return <Antes dia={dato} />;
    case 'sesion': return <Sesion />;
    case 'cierre': return <Cierre key={dato} id={dato} />;
    case 'plan': return <Plan />;
    case 'bloque': return <EditarBloque key={dato} id={dato} />;
    case 'progreso': return <Progreso />;
    case 'ejercicios': return <Ejercicios />;
    case 'ejercicio': return <EditarEjercicio key={dato} id={dato} />;
    case 'gimnasio': return <Gimnasio key={dato} id={dato} />;
    default: return <Inicio />;
  }
}
