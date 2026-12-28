// Piezas que se repiten en todas las pantallas.
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Botón que da un paso al tocarlo y acelera si lo mantienes presionado. */
function BotonPaso({ hacer, etiqueta, children, inactivo }: { hacer: () => void; etiqueta: string; children: ReactNode; inactivo?: boolean }) {
  const fn = useRef(hacer);
  fn.current = hacer;
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  const repitio = useRef(false);
  const parar = () => clearTimeout(t.current);
  useEffect(() => parar, []);
  const empezar = () => {
    repitio.current = false;
    let espera = 160;
    const seguir = () => {
      repitio.current = true;
      fn.current();
      espera = Math.max(35, espera * 0.9);
      t.current = setTimeout(seguir, espera);
    };
    parar();
    t.current = setTimeout(seguir, 400);
  };
  return (
    <button type="button" className="paso-boton" aria-label={etiqueta} disabled={inactivo}
      onPointerDown={empezar} onPointerUp={parar} onPointerLeave={parar} onPointerCancel={parar} onContextMenu={(e) => e.preventDefault()}
      onClick={() => { if (!repitio.current) fn.current(); repitio.current = false; }}>{children}</button>
  );
}

/** El número entre − y +. Si se puede escribir, al tocarlo se abre el teclado. */
function Valor({ valor, nombre, escribir, min = 0 }: { valor: string | number; nombre: string; escribir?: (n: number) => void; min?: number }) {
  const [texto, setTexto] = useState<string | null>(null);
  if (!escribir) return <b data-paso={nombre} aria-live="polite">{valor}</b>;
  if (texto === null) return <button type="button" className="escribible" aria-label={`Escribir ${nombre}: ${valor}`} onClick={() => setTexto(String(valor))}><b data-paso={nombre}>{valor}</b></button>;
  const leer = (t: string) => {
    const n = Math.round(Number(t.trim().replace(',', '.')) * 100) / 100;
    return t.trim() === '' || !Number.isFinite(n) || n < min || n > 999 ? null : n;
  };
  return (
    <input autoFocus inputMode="decimal" enterKeyHint="done" autoComplete="off" className="escribiendo" aria-label={`Escribir ${nombre}`} aria-invalid={leer(texto) === null} value={texto}
      onFocus={(e) => e.target.select()}
      // Se aplica mientras escribes: si tocas "Guardar serie" sin cerrar el teclado, no se pierde.
      onChange={(e) => { setTexto(e.target.value); const n = leer(e.target.value); if (n !== null) escribir(n); }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      onBlur={() => setTexto(null)} />
  );
}

export function Paso({ valor, unidad, menos, mas, nombre, extra, sinMenos, sinMas, clase = '', escribir, min }: {
  escribir?: (n: number) => void; min?: number;
  valor: string | number; unidad?: string; menos: () => void; mas: () => void; nombre: string; extra?: string; sinMenos?: boolean; sinMas?: boolean; clase?: string;
}) {
  return (
    <div className={`paso ${clase}`}>
      <BotonPaso hacer={menos} etiqueta={`Menos: ${nombre}`} inactivo={sinMenos}>−</BotonPaso>
      <div className="paso-valor" aria-live="polite"><span><Valor valor={valor} nombre={nombre} escribir={escribir} min={min} />{unidad && <i> {unidad}</i>}</span>{extra && <small>{extra}</small>}</div>
      <BotonPaso hacer={mas} etiqueta={`Más: ${nombre}`} inactivo={sinMas}>+</BotonPaso>
    </div>
  );
}

/** Renglón compacto con nombre, − y +. */
export function PasoFila(p: { valor: string | number; menos: () => void; mas: () => void; nombre: string; escribir?: (n: number) => void; min?: number }) {
  return (
    <div className="paso-fila">
      <span>{p.nombre}</span>
      <BotonPaso hacer={p.menos} etiqueta={`Menos: ${p.nombre}`}>−</BotonPaso>
      <Valor valor={p.valor} nombre={p.nombre} escribir={p.escribir} min={p.min} />
      <BotonPaso hacer={p.mas} etiqueta={`Más: ${p.nombre}`}>+</BotonPaso>
    </div>
  );
}

export function Opciones<T extends string | number | boolean>({ opciones, valor, elegir, columnas, etiqueta }: {
  opciones: { valor: T; texto: ReactNode; aria?: string }[]; valor: T | null; elegir: (v: T) => void; columnas?: number; etiqueta: string;
}) {
  return (
    <div role="group" aria-label={etiqueta} className={columnas ? 'opciones rejilla' : 'opciones'} style={columnas ? { gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))` } : undefined}>
      {opciones.map((o) => (
        <button type="button" key={String(o.valor)} className="opcion" aria-pressed={o.valor === valor} aria-label={o.aria} onClick={() => elegir(o.valor)}>{o.texto}</button>
      ))}
    </div>
  );
}

/** Motivo opcional: tocarlo otra vez lo quita. */
export const Motivos = ({ lista, valor, elegir }: { lista: string[]; valor: string; elegir: (v: string) => void }) => (
  <div className="grupo">
    <div className="pregunta">¿Por qué? <span>(opcional)</span></div>
    <Opciones etiqueta="Motivo" opciones={lista.map((v) => ({ valor: v, texto: v }))} valor={valor} elegir={(v) => elegir(v === valor ? '' : v)} />
  </div>
);

export function Hoja({ titulo, cerrar, children, arriba, accion = 'Cerrar' }: { titulo: string; cerrar: () => void; children: ReactNode; arriba?: boolean; accion?: string }) {
  return (
    <div className={arriba ? 'velo arriba' : 'velo'} onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div className="hoja" role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="hoja-titulo"><h2>{titulo}</h2><button type="button" className="texto" onClick={cerrar}>{accion}</button></div>
        <div className="hoja-cuerpo">{children}</div>
      </div>
    </div>
  );
}

/** Número que se escribe. Solo avisa cuando el valor es válido. */
export function CampoNumero({ valor, cambiar, etiqueta, min = 0, max = 999, entero, vacio, placeholder }: {
  valor: number | null; cambiar: (n: number | null) => void; etiqueta: string; min?: number; max?: number; entero?: boolean; vacio?: boolean; placeholder?: string;
}) {
  const [texto, setTexto] = useState(valor === null ? '' : String(valor));
  const leer = (t: string) => {
    const n = Number(t.replace(',', '.'));
    return t.trim() === '' || !Number.isFinite(n) || n < min || n > max || (entero && !Number.isInteger(n)) ? null : n;
  };
  const malo = texto.trim() === '' ? !vacio : leer(texto) === null;
  return (
    <input inputMode={entero ? 'numeric' : 'decimal'} className="campo" aria-label={etiqueta} aria-invalid={malo} placeholder={placeholder} value={texto}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setTexto(e.target.value);
        const n = leer(e.target.value);
        if (n !== null || (vacio && e.target.value.trim() === '')) cambiar(n);
      }}
      onBlur={() => { if (malo) setTexto(valor === null ? '' : String(valor)); }} />
  );
}
