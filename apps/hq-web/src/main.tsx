import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App.js';
import './styles.css';
import './Modal.css';
import './PeopleWorkspace.css';

const container = document.getElementById('root');
if (!container) throw new Error('TibaTrace HQ root container is missing.');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
