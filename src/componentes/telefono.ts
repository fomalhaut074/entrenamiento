// Funciones del teléfono: pantalla encendida, aviso al terminar el descanso, instalación y botón Atrás.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

/** Mantiene la pantalla encendida mientras esta pantalla está abierta. */
export function usarPantallaEncendida() {
  useEffect(() => {
    let candado: WakeLockSentinel | null = null;
    let activo = true;
    const pedir = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        const c = await navigator.wakeLock.request('screen');
        if (activo) candado = c; else void c.release();
      } catch { /* con batería baja Android puede negarlo; la app sigue igual */ }
    };
    void pedir();
    // Android suelta el candado al cambiar de app: hay que pedirlo otra vez al volver.
    document.addEventListener('visibilitychange', pedir);
    return () => { activo = false; document.removeEventListener('visibilitychange', pedir); void candado?.release(); };
  }, []);
}

/** La hora actual, que se refresca sola. El descanso se calcula con ella, no contando segundos. */
export function usarAhora(activo: boolean) {
  const [ahora, setAhora] = useState(Date.now());
  useEffect(() => {
    if (!activo) return;
    const ver = () => setAhora(Date.now());
    ver();
    const t = setInterval(ver, 250);
    document.addEventListener('visibilitychange', ver);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', ver); };
  }, [activo]);
  return ahora;
}

let audio: AudioContext | null = null;
/** El navegador solo permite sonido después de un toque; por eso se prepara al guardar la serie. */
export function prepararSonido() {
  try { audio ??= new AudioContext(); void audio.resume(); } catch { audio = null; }
}
export function avisar() {
  navigator.vibrate?.([200, 100, 200]);
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = 880;
  g.gain.setValueAtTime(0.2, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.5);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.5);
}

/** El botón Atrás de Android cierra la ventana abierta en vez de salir de la pantalla. */
export function usarAtras(abierta: boolean, cerrar: () => void) {
  const fn = useRef(cerrar);
  fn.current = cerrar;
  useEffect(() => {
    if (!abierta) return;
    let porAtras = false;
    history.pushState({ ventana: true }, '');
    const alVolver = () => { porAtras = true; fn.current(); };
    window.addEventListener('popstate', alVolver);
    return () => {
      window.removeEventListener('popstate', alVolver);
      if (!porAtras && history.state?.ventana) history.back();
    };
  }, [abierta]);
}

/**
 * Cambia de pantalla después de cerrar una ventana. Cerrarla da un "atrás" que tarda un momento:
 * si cambias antes de que termine, ese "atrás" te regresa a la pantalla que acabas de dejar.
 */
export function trasCerrar(f: () => void) {
  if (history.state?.ventana) window.addEventListener('popstate', () => setTimeout(f), { once: true }); else f();
}

// ---- Instalación ----
interface EventoInstalar extends Event { prompt(): Promise<unknown> }
let evento: EventoInstalar | null = null;
const oyentes = new Set<() => void>();
const poner = (e: EventoInstalar | null) => { evento = e; oyentes.forEach((f) => f()); };
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); poner(e as EventoInstalar); });
window.addEventListener('appinstalled', () => poner(null));
export function usarInstalar() {
  const e = useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f); }, () => evento);
  return e ? () => { void e.prompt(); poner(null); } : null;
}

/** Pide que Android no borre los datos para liberar espacio. null mientras no se sabe. */
export function usarPersistencia() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    void (async () => {
      if (!navigator.storage?.persist) return setOk(false);
      setOk((await navigator.storage.persisted()) || (await navigator.storage.persist()));
    })();
  }, []);
  return ok;
}
