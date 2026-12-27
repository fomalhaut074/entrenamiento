import { useState } from 'react';
import { CampoNumero } from '../componentes/ui';
import { guardarAjuste } from '../datos/db';
import type { Marca } from '../motor/tipos';

const LISTA = [['press-banca', 'Press banca'], ['sentadilla', 'Sentadilla'], ['hip-thrust', 'Hip thrust']] as const;

/** Primera vez: tus marcas se escriben aquí y no en el código, porque el código es público. */
export function Bienvenida() {
  const [m, setM] = useState<Record<string, { peso: number | null; reps: number | null }>>({});
  const poner = (id: string, cambio: object) => setM((x) => ({ ...x, [id]: { ...(x[id] ?? { peso: null, reps: null }), ...cambio } }));
  const guardar = () => {
    void navigator.storage?.persist?.();
    const listas = Object.entries(m).filter(([, v]) => v.peso && v.reps) as [string, Marca][];
    void guardarAjuste('marcas', Object.fromEntries(listas));
  };
  return (
    <main className="pantalla">
      <header className="cabecera"><h1>Tus mejores marcas</h1><p>Sirven para sugerirte el primer peso, al 80 % porque vienes de una pausa. Después cuenta lo que levantes.</p></header>
      <div className="cuerpo">
        <div className="marcas">
          <span /><span>Kilos</span><span>Repeticiones</span>
          {LISTA.map(([id, nombre]) => (
            <div key={id} className="contenido">
              <b>{nombre}</b>
              <CampoNumero vacio valor={null} etiqueta={`Kilos de ${nombre}`} cambiar={(n) => poner(id, { peso: n })} max={500} />
              <CampoNumero vacio entero valor={null} etiqueta={`Repeticiones de ${nombre}`} cambiar={(n) => poner(id, { reps: n })} max={50} />
            </div>
          ))}
        </div>
        <p className="nota">Se guardan solo en tu teléfono. Puedes dejar en blanco lo que no sepas.</p>
        <button className="principal al-fondo" onClick={guardar}>Continuar</button>
      </div>
    </main>
  );
}
