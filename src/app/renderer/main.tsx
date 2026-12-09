import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { AppProvider } from './store.js';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <AppProvider api={window.hyperx}>
    <App />
  </AppProvider>,
);
