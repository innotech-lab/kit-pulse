import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './core/App.tsx';
import './ui/tokens.css';
import './ui/base.css';
import './ui/InstallApp.tsx';
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch((error: unknown) => console.error('Service worker indisponible', error)); });
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
