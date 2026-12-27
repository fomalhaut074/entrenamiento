// Para que la app nunca se quede en blanco sin explicar qué pasa.
import { Component, useEffect, useState, type ReactNode } from 'react';

function Aviso({ titulo, children, detalle }: { titulo: string; children: ReactNode; detalle?: string }) {
  return (
    <main className="pantalla">
      <header className="cabecera"><h1>{titulo}</h1><p>Tus registros siguen en el teléfono.</p></header>
      <div className="cuerpo">
        {children}
        <p className="nota">No borres los datos de Chrome ni desinstales la app: ahí están tus registros.</p>
        {detalle && <p className="nota">Detalle para revisar: {detalle}</p>}
        <button className="principal al-fondo" onClick={() => location.reload()}>Reintentar</button>
      </div>
    </main>
  );
}

/** Mientras se leen los datos no muestra nada; si tardan demasiado, explica qué hacer. */
export function Esperando() {
  const [tarda, setTarda] = useState(false);
  useEffect(() => { const t = setTimeout(() => setTarda(true), 2500); return () => clearTimeout(t); }, []);
  if (!tarda) return null;
  return (
    <Aviso titulo="Tus datos están ocupados">
      <p>Suele pasar cuando la app quedó abierta en otra ventana, por ejemplo en una pestaña de Chrome.</p>
      <p>Abre las apps recientes, cierra esa ventana y regresa. Esta pantalla se quita sola cuando los datos responden.</p>
    </Aviso>
  );
}

/** Atrapa los errores de cualquier pantalla. React exige que esto sea una clase. */
export class Resguardo extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <Aviso titulo="Algo falló en esta pantalla" detalle={`${error.name}: ${error.message}`.slice(0, 300)}><p>Toca Reintentar. Si se repite, mándame una captura de esta pantalla.</p></Aviso>;
  }
}

/** Avisa si una escritura tarda; el aviso se quita solo cuando por fin termina. */
export async function vigilar<T>(trabajo: Promise<T>, avisar: (hay: boolean) => void): Promise<T> {
  const t = setTimeout(() => avisar(true), 2500);
  try {
    const r = await trabajo;
    avisar(false);
    return r;
  } catch (e) {
    avisar(true);
    throw e;
  } finally { clearTimeout(t); }
}
