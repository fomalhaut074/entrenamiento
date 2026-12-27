import { createRoot } from 'react-dom/client';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './estilos.css';
import { App } from './App';
import { Resguardo } from './componentes/Resguardo';
import { db } from './datos/db';
import { alTerminarDeGuardar } from './datos/usarSesion';
import './componentes/telefono';

createRoot(document.getElementById('root')!).render(<Resguardo><App /></Resguardo>);

// Al pasar a segundo plano, suelta la base de datos cuando ya se guardó todo.
// Android puede congelar la ventana, y una ventana congelada que la esté usando bloquea a las demás.
// La siguiente lectura la vuelve a abrir sola.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  void alTerminarDeGuardar().then(() => { if (document.visibilityState === 'hidden') db.close({ disableAutoOpen: false }); });
});
