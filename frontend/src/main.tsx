import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';
import './platform/app-layout.css';
import './platform/refresh.css';
import './platform/spoty-desktop-design.css';
import './platform/player-polish.css';
import './platform/visual-beta.css';

document.documentElement.classList.add('spoty-ui');
if (import.meta.env.PROD && 'serviceWorker' in navigator && !window.SpotyAndroid && !window.SpotyDesktop) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
