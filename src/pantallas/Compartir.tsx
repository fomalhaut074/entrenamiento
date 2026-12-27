import { useEffect, useState } from 'react';
import { Hoja, Opciones } from '../componentes/ui';
import { cargarTodas } from '../datos/consultas';
import { db, enPrueba, guardarAjuste } from '../datos/db';
import { alTerminarDeGuardar } from '../datos/usarSesion';
import { generarCSV } from '../motor/csv';
import { fechaISO, sumarDias } from '../motor/formato';

type Rango = 'todo' | 'bloque' | 'semana';

/** Arma los archivos antes del toque: el menú del teléfono solo se abre justo al tocar el botón. */
async function preparar(rango: Rango) {
  await alTerminarDeGuardar();
  const [todas, estados, medidas] = await Promise.all([cargarTodas(), db.estadosDiarios.toArray(), db.medidas.toArray()]);
  const hoy = fechaISO(Date.now());
  const listas = todas.filter((t) => t.sesion.estado !== 'abierta');
  let sesiones = listas, desde = '';
  if (rango === 'semana') {
    desde = sumarDias(hoy, -6);
    sesiones = listas.filter((t) => fechaISO(t.sesion.inicio) >= desde);
  } else if (rango === 'bloque') {
    const bloque = listas.at(-1)?.sesion.bloqueId;
    sesiones = listas.filter((t) => t.sesion.bloqueId === bloque);
    desde = sesiones[0] ? fechaISO(sesiones[0].sesion.inicio) : hoy;
  }
  const csv = generarCSV({ sesiones, estados: estados.filter((e) => e.fecha >= desde), medidas: medidas.filter((m) => m.fecha >= desde) });
  const archivos = Object.entries(csv).map(([n, t]) => new File([t], `${enPrueba ? 'INVENTADO_' : ''}${n}_${hoy}.csv`, { type: 'text/csv' }));
  return { archivos, ids: sesiones.map((s) => s.sesion.id) };
}

export function Compartir({ cerrar }: { cerrar: () => void }) {
  const [rango, setRango] = useState<Rango>('todo');
  const [listo, setListo] = useState<Awaited<ReturnType<typeof preparar>> | null>(null);
  const [mensaje, setMensaje] = useState('');
  useEffect(() => {
    let vigente = true;
    setListo(null);
    preparar(rango).then((r) => { if (vigente) setListo(r); }, () => setMensaje('No pude preparar los archivos. Cierra esta ventana y vuelve a intentar.'));
    return () => { vigente = false; };
  }, [rango]);
  const puede = !!listo && !!navigator.canShare?.({ files: listo.archivos });

  const respaldado = async (ids: string[]) => {
    await db.sesiones.where('id').anyOf(ids).modify({ respaldada: true });
    await guardarAjuste('ultimoRespaldo', fechaISO(Date.now()));
  };
  const compartir = async () => {
    try {
      await navigator.share({ files: listo!.archivos, title: 'Registros de entrenamiento' });
      await respaldado(listo!.ids);
      setMensaje('Listo. Revisa en Drive que hayan llegado los 5 archivos.');
    } catch (e) {
      setMensaje((e as Error).name === 'AbortError' ? 'No se compartió nada.' : 'El teléfono no pudo compartirlos. Usa Descargar.');
    }
  };
  const descargar = async () => {
    for (const f of listo!.archivos) {
      const url = URL.createObjectURL(f);
      const a = Object.assign(document.createElement('a'), { href: url, download: f.name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      await new Promise((r) => setTimeout(r, 250)); // Chrome ignora descargas demasiado seguidas
    }
    await respaldado(listo!.ids);
    setMensaje('Descargué 5 archivos. Si Chrome te pide permiso para varios, acéptalo.');
  };
  return (
    <Hoja titulo="Compartir registros" cerrar={cerrar}>
      <Opciones etiqueta="Qué compartir" valor={rango} elegir={(v) => { setRango(v); setMensaje(''); }} opciones={[{ valor: 'todo', texto: 'Todo' }, { valor: 'bloque', texto: 'Este bloque' }, { valor: 'semana', texto: 'Última semana' }]} />
      <p>Van tus series, sesiones, cómo llegaste cada día y tus medidas. {puede || !listo ? 'En el menú del teléfono elige Drive.' : 'Este navegador no permite compartir archivos: descárgalos.'}</p>
      {(puede || !listo) && <button className="principal" disabled={!listo} onClick={() => void compartir()}>Compartir</button>}
      <button className={puede || !listo ? 'borde' : 'principal'} disabled={!listo} onClick={() => void descargar()}>Descargar en el teléfono</button>
      <p role="status" className="fuerte">{mensaje}</p>
    </Hoja>
  );
}
