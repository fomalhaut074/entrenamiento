// Un "hook" conecta datos con pantallas: cuando la sesión cambia, React vuelve a dibujar.
import { useCallback, useEffect, useRef, useState } from 'react';
import { reducir, type Accion } from '../motor/sesion';
import { vigilar } from '../componentes/Resguardo';
import type { EstadoSesion } from '../motor/tipos';
import { cargarSesion, guardarCambios } from './consultas';

let cola: Promise<unknown> = Promise.resolve();
/** Espera a que termine de guardarse todo lo pendiente. */
export const alTerminarDeGuardar = () => cola;

export function usarSesion(id: string | null) {
  const [estado, setEstado] = useState<EstadoSesion | null | undefined>(undefined);
  const [error, setError] = useState(false);
  const actual = useRef<EstadoSesion | null>(null);

  useEffect(() => {
    let vigente = true;
    void (id ? cola.then(() => cargarSesion(id)) : Promise.resolve(null)).then((s) => {
      if (!vigente) return;
      actual.current = s;
      setEstado(s);
    });
    return () => { vigente = false; };
  }, [id]);

  const hacer = useCallback((accion: Accion) => {
    const antes = actual.current;
    if (!antes) return;
    const ahora = reducir(antes, accion);
    if (ahora === antes) return;
    actual.current = ahora;
    setEstado(ahora);
    // Cada cambio se escribe en orden, justo después de tocarlo.
    cola = vigilar(cola.then(() => guardarCambios(antes, ahora)), setError).catch(() => {});
  }, []);

  return { estado, hacer, error };
}
