import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global.css';
import './styles/ui.css';
import './styles/code.css';
import './styles/studio.css';
import './styles/landing.css';
import App from './App';
import { SettingsProvider } from './state/store';
import { ToastProvider } from './components/ui/Toast';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root is missing from index.html.');

createRoot(root).render(
  <StrictMode>
    <ToastProvider>
      <SettingsProvider>
        <App />
      </SettingsProvider>
    </ToastProvider>
  </StrictMode>,
);
