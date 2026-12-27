// Gráficas dibujadas en SVG, sin bibliotecas. El valor elegido se lee arriba y todo está también en una tabla.
import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { deISO, fechaCorta } from '../motor/formato';

const ANCHO = 354, ALTO = 190, IZQ = 38, DER = 12, ARRIBA = 14, ABAJO = 24;

/** Marcas redondas para el eje: 60, 65, 70… */
function escala(min: number, max: number, desdeCero = false) {
  const lo = desdeCero ? 0 : min, rango = Math.max(max - lo, desdeCero ? 1 : Math.max(0.4, max * 0.02));
  const bruto = rango / 3, base = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 2.5, 5, 10].map((k) => k * base).find((k) => k >= bruto)!;
  const desde = Math.floor(lo / paso + 1e-9) * paso, marcas: number[] = [];
  for (let v = desde; marcas.length < 8; v += paso) { marcas.push(Math.round(v * 1000) / 1000); if (v >= max - 1e-9 && marcas.length > 1) break; }
  return marcas;
}

/** Tocar o arrastrar elige el dato más cercano; con teclado, las flechas. */
function usarElegido(n: number, xs: number[]) {
  const [i, setI] = useState<number | null>(null);
  const actual = i === null || i >= n ? n - 1 : i;
  const cerca = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * ANCHO;
    setI(xs.reduce((m, v, k) => (Math.abs(v - x) < Math.abs(xs[m] - x) ? k : m), 0));
  };
  return {
    actual,
    eventos: {
      tabIndex: 0, onPointerDown: cerca, onPointerMove: cerca,
      onKeyDown: (e: KeyboardEvent) => {
        const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        if (d) { e.preventDefault(); setI(Math.min(n - 1, Math.max(0, actual + d))); }
      }
    }
  };
}

function Ejes({ marcas, y }: { marcas: number[]; y: (v: number) => number }) {
  return <>{marcas.map((v) => <g key={v}><line x1={IZQ} x2={ANCHO - DER} y1={y(v)} y2={y(v)} className="guia" /><text x={IZQ - 6} y={y(v) + 4} textAnchor="end">{v}</text></g>)}</>;
}

export interface PuntoLinea { fecha: string; valor: number; texto: string; detalle?: string; suelto?: number }

/** Línea en el tiempo. `suelto` dibuja además el registro de ese día como un punto claro. */
export function Linea({ puntos, titulo, leyenda }: { puntos: PuntoLinea[]; titulo: string; leyenda?: { linea: string; suelto: string } }) {
  const t = puntos.map((p) => deISO(p.fecha).getTime());
  const [a, b] = [t[0], t.at(-1)!];
  const x = (v: number) => (a === b ? (IZQ + ANCHO - DER) / 2 : IZQ + 6 + ((v - a) / (b - a)) * (ANCHO - DER - IZQ - 12));
  const todos = puntos.flatMap((p) => (p.suelto === undefined ? [p.valor] : [p.valor, p.suelto]));
  const marcas = escala(Math.min(...todos), Math.max(...todos));
  const [lo, hi] = [marcas[0], marcas.at(-1)!];
  const y = (v: number) => ALTO - ABAJO - ((v - lo) / (hi - lo)) * (ALTO - ABAJO - ARRIBA);
  const xs = t.map(x);
  const { actual, eventos } = usarElegido(puntos.length, xs);
  const p = puntos[actual];
  const medio = puntos.length > 4 && b > a ? (a + b) / 2 : null;
  return (
    <figure className="grafica">
      <figcaption>{titulo}</figcaption>
      <div className="lectura" aria-live="polite"><b>{p.texto}</b><span>{fechaCorta(p.fecha)}{p.detalle ? `. ${p.detalle}` : ''}</span></div>
      <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} role="img" aria-label={`${titulo}. Usa las flechas para recorrer los datos.`} {...eventos}>
        <Ejes marcas={marcas} y={y} />
        <line x1={xs[actual]} x2={xs[actual]} y1={ARRIBA} y2={ALTO - ABAJO} className="cruz" />
        {puntos.map((q, i) => q.suelto !== undefined && <circle key={i} cx={xs[i]} cy={y(q.suelto)} r={i === actual ? 5 : 3} className="suelto" />)}
        <polyline points={puntos.map((q, i) => `${xs[i]},${y(q.valor)}`).join(' ')} className="linea" />
        {!leyenda && puntos.map((q, i) => <circle key={i} cx={xs[i]} cy={y(q.valor)} r={i === actual ? 6 : 4} className="punto" />)}
        {leyenda && <circle cx={xs[actual]} cy={y(p.valor)} r={6} className="punto" />}
        <text x={xs[0]} y={ALTO - 6} textAnchor={puntos.length > 1 ? 'start' : 'middle'}>{fechaCorta(puntos[0].fecha)}</text>
        {medio && <text x={x(medio)} y={ALTO - 6} textAnchor="middle">{fechaCorta(new Date(medio).toISOString().slice(0, 10))}</text>}
        {b > a && <text x={xs.at(-1)} y={ALTO - 6} textAnchor="end">{fechaCorta(puntos.at(-1)!.fecha)}</text>}
      </svg>
      {leyenda && <div className="leyenda"><span><i className="clave-linea" />{leyenda.linea}</span><span><i className="clave-punto" />{leyenda.suelto}</span></div>}
    </figure>
  );
}

export interface Columna { nombre: string; largo: string; hecho: number; plan: number }

/** Una columna por semana y una raya con lo que pedía el plan. */
export function Columnas({ columnas, titulo, elegida, elegir }: { columnas: Columna[]; titulo: string; elegida: number; elegir: (i: number) => void }) {
  const marcas = escala(0, Math.max(1, ...columnas.map((c) => Math.max(c.hecho, c.plan))), true);
  const hi = marcas.at(-1)!;
  const y = (v: number) => ALTO - ABAJO - (v / hi) * (ALTO - ABAJO - ARRIBA);
  const paso = (ANCHO - DER - IZQ) / columnas.length, ancho = Math.min(24, paso - 4);
  const c = columnas[elegida];
  const cada = Math.ceil(columnas.length / 8);
  const n = (v: number) => String(Math.round(v * 10) / 10);
  return (
    <figure className="grafica">
      <figcaption>{titulo}</figcaption>
      <div className="lectura" aria-live="polite"><b>{n(c.hecho)} de {n(c.plan)} series</b><span>{c.largo}</span></div>
      <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} role="group" aria-label={titulo}>
        <Ejes marcas={marcas} y={y} />
        {columnas.map((q, i) => {
          const x = IZQ + paso * i + (paso - ancho) / 2, h = Math.max(0, ALTO - ABAJO - y(q.hecho)), r = Math.min(4, h);
          return (
            <g key={q.largo} className={i === elegida ? 'columna elegida' : 'columna'} role="button" tabIndex={0} aria-pressed={i === elegida} aria-label={`${q.largo}: ${n(q.hecho)} de ${n(q.plan)} series`}
              onClick={() => elegir(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(i); } }}>
              <rect x={IZQ + paso * i} y={0} width={paso} height={ALTO} fill="transparent" />
              {h > 0 && <path d={`M${x},${ALTO - ABAJO}v${-(h - r)}q0,${-r} ${r},${-r}h${ancho - 2 * r}q${r},0 ${r},${r}v${h - r}z`} />}
              {q.plan > 0 && <line x1={x - 2} x2={x + ancho + 2} y1={y(q.plan)} y2={y(q.plan)} className="previsto" />}
              {(i % cada === 0 || i === elegida) && (i === elegida || Math.abs(i - elegida) >= cada) && <text x={x + ancho / 2} y={ALTO - 6} textAnchor="middle">{q.nombre}</text>}
            </g>
          );
        })}
      </svg>
      <div className="leyenda"><span><i className="clave-barra" />Hechas</span><span><i className="clave-plan" />Pedía el plan</span></div>
    </figure>
  );
}

export const Tabla = ({ columnas, filas, titulo = 'Ver los datos en tabla' }: { columnas: string[]; filas: (string | number)[][]; titulo?: string }) => (
  <details className="tabla"><summary>{titulo}</summary>
    <table><thead><tr>{columnas.map((c) => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{filas.map((f, i) => <tr key={i}>{f.map((v, k) => (k ? <td key={k}>{v}</td> : <th key={k} scope="row">{v}</th>))}</tr>)}</tbody></table>
  </details>
);
