import { createRoot } from 'react-dom/client';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './estilos.css';
import { App } from './App';
import './componentes/telefono';

createRoot(document.getElementById('root')!).render(<App />);
