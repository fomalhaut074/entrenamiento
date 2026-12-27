import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Esperando } from './componentes/Resguardo';
import { Antes } from './pantallas/Antes';
import { Bienvenida } from './pantallas/Bienvenida';
import { Cierre } from './pantallas/Cierre';
import { Gimnasio } from './pantallas/Gimnasio';
import { Inicio } from './pantallas/Inicio';
import { Plan } from './pantallas/Plan';
import { Sesion } from './pantallas/Sesion';
import { db } from './datos/db';

/** Cambia de pantalla con la parte de la dirección que va después de #. */
export const ir = (ruta: string, sinRegreso = false) => {
  if (sinRegreso) location.replace('#/' + ruta); else location.hash = '#/' + ruta;
};
const leer = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);

export function App() {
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
    case 'gimnasio': return <Gimnasio key={dato} id={dato} />;
    default: return <Inicio />;
  }
}
