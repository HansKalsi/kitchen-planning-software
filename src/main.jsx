import React from 'react';
import ReactDOM from 'react-dom/client';
import { MantineProvider, createTheme } from '@mantine/core';
import '@mantine/core/styles.css';
import App from './App.jsx';
import { initPersistence } from './store/persistence';
import './styles/global.scss';

const theme = createTheme({
  primaryColor: 'teal',
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  defaultRadius: 'md',
});

// Hydrate from the durable on-disk plan file, then keep it in sync.
initPersistence();

// Dev-only: expose the store for debugging / automated checks.
if (import.meta.env.DEV) {
  import('./store/useStore').then((m) => {
    window.__kp = m.useStore;
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="light">
      <App />
    </MantineProvider>
  </React.StrictMode>
);
