import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/ibm-plex-sans-condensed/latin-400.css';
import '@fontsource/ibm-plex-sans-condensed/latin-500.css';
import '@fontsource/ibm-plex-sans-condensed/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import '@fontsource/fraunces/latin-600.css';
import './index.css';
import App from './App';
import { StoreProvider } from './lib/store';
import { TooltipProvider } from './components/RoleScores';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <StoreProvider>
      <TooltipProvider>
        <App />
      </TooltipProvider>
    </StoreProvider>
  </React.StrictMode>,
);
