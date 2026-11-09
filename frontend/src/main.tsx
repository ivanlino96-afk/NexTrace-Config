import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './presentation/styles/index.css';

import { DatabaseProvider } from './presentation/context/DatabaseContext';
import { AuthProvider } from './presentation/context/AuthContext';
import { msalReady } from './config/msalInstance';

msalReady.then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AuthProvider>
        <DatabaseProvider>
          <App />
        </DatabaseProvider>
      </AuthProvider>
    </StrictMode>,
  );
});
