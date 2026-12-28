import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ir } from '../App';
import { Esperando } from '../componentes/Resguardo';
import { Opciones, PasoFila } from '../componentes/ui';
import reglas from '../config/reglas.json';
import { cargarMemoria, cargarPlan, crearSesion, prepararEjercicios } from '../datos/consultas';
import { ajuste, db, guardarAjuste } from '../datos/db';
import { fechaISO, minuscula, nombreDia, num } from '../motor/formato';
import { ejerciciosDelDia, posicionActual, repartoDelDia } from '../motor/plan';
import type { EstadoDiario } from '../motor/tipos';

const PREGUNTAS = [['energia', 'Energía'], ['cuerpo', 'Cuerpo recuperado'], ['bienestar', 'Bienestar general'], ['calma', 'Calma, sin estrés'], ['ganas', 'Ganas de entrenar']] as const;

async function leer() {
  const hoy = fechaISO(Date.now());
  const [plan, sesiones, gimnasios, gimnasioId, equipos, discos, catalogo, memoria, recs, estado] = await Promise.all([
    cargarPlan(), db.sesiones.toArray(), db.gimnasios.toArray(), ajuste<string>('gimnasioId'), db.equipos.toArray(), db.discos.toArray(),
    db.ejercicios.toArray(), cargarMemoria(), db.recomendaciones.toArray(), db.estadosDiarios.get(hoy)
  ]);
  return { hoy, plan, sesiones, gimnasios, gimnasioId, equipos, discos, catalogo, memoria, recs, estado };
}

export function Antes({ dia }: { dia: string }) {
  const d = useLiveQuery(leer);
  const [cambios, setCambios] = useState<Record<string, boolean>>({});
  const [verTodo, setVerTodo] = useState(false);
  const [nota, setNota] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  if (!d) return <Esperando />;
  const p = posicionActual(d.plan, d.sesiones);
  const gym = d.gimnasios.find((g) => g.id === d.gimnasioId) ?? d.gimnasios[0];
  if (!p || !p.pendientes.includes(dia) || !gym) {
    return <main className="pantalla"><div className="cuerpo"><p>Ese día ya no está pendiente.</p><button className="principal" onClick={() => ir('', true)}>Ir al inicio</button></div></main>;
  }
  const sinSubida = d.recs.some((r) => r.id === `subida:${p.bloque.id}` && r.decision === 'rechazada');
  const hay = (clave: string, normal: boolean) => cambios[clave] ?? normal;
  const conEquipo = (c: Record<string, boolean>) => ({
    equipos: d.equipos.map((e) => e.id).filter((id) => c[id] ?? gym.equipos.includes(id)),
    // Los discos se guardan por kilos; "1" y "1.25" son las casillas que más cambian el salto.
    discos: d.discos.filter((x) => c['disco' + x.kg] ?? gym.discos.some((g) => g.kg === x.kg)).map((x) => gym.discos.find((g) => g.kg === x.kg) ?? x),
    barraKg: gym.barraKg, barraZKg: gym.barraZKg, saltos: gym.saltos
  });
  const armar = (c: Record<string, boolean>) => prepararEjercicios({ bloque: p.bloque, semana: p.semana, dia, equipo: conEquipo(c), catalogo: d.catalogo, memoria: d.memoria, sinSubida, sesionId: '' });
  const normal = armar({});
  // El equipo de lo que pide el plan y el de la variante con la que lo haces.
  const usados = new Set([...ejerciciosDelDia(p.bloque, dia, p.semana).flatMap((e) => d.catalogo.find((c) => c.id === e.ejercicioId)?.equipo ?? []), ...normal.flatMap((e) => e.hecho.equipo)]);
  const chips = [
    ...d.equipos.filter((e) => verTodo || usados.has(e.id)).map((e) => ({ clave: e.id, nombre: e.nombre, on: hay(e.id, gym.equipos.includes(e.id)) })),
    ...[1, 1.25].map((kg) => ({ clave: 'disco' + kg, nombre: `Discos de ${kg} kg`, on: hay('disco' + kg, gym.discos.some((x) => x.kg === kg)) }))
  ];
  const cambiar = (clave: string, on: boolean) => {
    const c = { ...cambios, [clave]: on };
    setCambios(c);
    if (clave.startsWith('disco')) {
      const tiene = (kg: number) => conEquipo(c).discos.some((x) => x.kg === kg);
      setNota(tiene(1) && tiene(1.25) ? 'Con los dos discos chicos hay saltos desde 0.5 kg.' : tiene(1.25) ? 'Los pesos con barra subirán de 2.5 en 2.5 kg.' : 'Los saltos con barra serán más grandes.');
      return;
    }
    const cambiados = armar(c).map((e, i) => ({ ...e, antes: normal[i].hecho })).filter((e) => e.motivo || e.hecho.id !== e.antes.id);
    setNota(cambiados.map((e) => (e.seriesHoy ? `${e.antes.nombre} pasa a ${minuscula(e.hecho.nombre)}.` : `${e.antes.nombre} queda omitido: no hay otro parecido.`)).join(' ') || 'La rutina queda igual.');
  };

  const estado: EstadoDiario = d.estado ?? { fecha: d.hoy, energia: null, cuerpo: null, bienestar: null, calma: null, ganas: null, sueno: null };
  const responder = (cambio: Partial<EstadoDiario>) => void db.estadosDiarios.put({ ...estado, ...cambio });
  const notas = PREGUNTAS.map(([k]) => estado[k]).filter((v): v is number => v !== null);
  const media = notas.reduce((a, b) => a + b, 0) / (notas.length || 1);
  const malDormido = estado.sueno !== null && estado.sueno < reglas.estado.suenoBajo;
  const consejo = (notas.length === 5 && media <= reglas.estado.mediaBaja) || malDormido ? 'Hoy conviene omitir la serie pesada y quitar una serie por ejercicio. Tú decides.'
    : notas.length < 5 ? 'También puedes empezar sin contestar.' : 'Todo en orden. Sigue el plan como está.';
  const dormir = (x: number) => responder({ sueno: estado.sueno === null ? 7.5 : Math.min(14, Math.max(0, estado.sueno + x)) });

  const empezar = async () => {
    setOcupado(true);
    try {
      await crearSesion({ bloque: p.bloque, semana: p.semana, dia, equipo: conEquipo(cambios), gimnasio: gym.nombre, gimnasioId: gym.id, sinSubida });
      ir('sesion', true);
    } catch {
      setOcupado(false);
      setError('No pude crear la sesión. Si dejaste una a medias, síguela desde Inicio.');
    }
  };
  return (
    <main className="pantalla">
      <header className="cabecera">
        <div className="sobre entre"><span>Día {nombreDia(dia, repartoDelDia(p.bloque, dia, p.semana))}, semana {p.semana}</span><button className="subrayado" onClick={() => ir('', true)}>Volver</button></div>
        <h1>Antes de empezar</h1>
        <p>Contesta lo que quieras. Tarda menos de 20 segundos.</p>
      </header>
      <div className="cuerpo">
        <label className="grupo"><b>¿Dónde entrenas?</b>
          <select className="campo" value={gym.id} onChange={(e) => { setCambios({}); setNota(''); void guardarAjuste('gimnasioId', e.target.value); }}>
            {d.gimnasios.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
          </select>
        </label>
        <div className="grupo">
          <b>Quita lo que no haya hoy</b>
          <div className="opciones">{chips.map((c) => <button key={c.clave} className="equipo" aria-pressed={c.on} onClick={() => cambiar(c.clave, !c.on)}>{c.nombre}</button>)}</div>
          <p className="nota">{nota || 'Solo cambia hoy.'}</p>
          <button className="texto izquierda" onClick={() => setVerTodo(!verTodo)}>{verTodo ? 'Ver solo lo del día' : 'Ver todo el equipo'}</button>
        </div>
        <div className="grupo">
          <div className="entre"><b>¿Cómo llegas?</b><span className="nota">1 es mal, 5 es bien</span></div>
          {PREGUNTAS.map(([k, texto]) => (
            <div key={k} className="pregunta-fila"><span>{texto}</span>
              <Opciones etiqueta={texto} columnas={5} valor={estado[k]} elegir={(v) => responder({ [k]: estado[k] === v ? null : v })} opciones={[1, 2, 3, 4, 5].map((n) => ({ valor: n, texto: n, aria: `${texto}, ${n} de 5` }))} />
            </div>
          ))}
        </div>
        <PasoFila nombre="Dormiste" valor={estado.sueno === null ? '— h' : `${num(estado.sueno)} h`} menos={() => dormir(-0.5)} mas={() => dormir(0.5)} />
        <div className="al-fondo grupo"><p className="fuerte">{error || consejo}</p><button className="principal" disabled={ocupado} onClick={() => void empezar()}>Empezar</button></div>
      </div>
    </main>
  );
}
