import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './app/App';
import './styles/fuentes.css';
import './styles/variables.css';
import './styles/globals.css';
import './styles/paginas.css';
// Antes de App: la marca de arranque de index.html usa estos estilos desde el primer cuadro.
import './ui/arranque.css';
import './ui/esqueleto.css';

const raiz = document.getElementById('raiz');
if (!raiz) throw new Error('No se encontró el elemento raíz');

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
