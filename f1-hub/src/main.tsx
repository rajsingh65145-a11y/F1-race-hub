import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { F1DataProvider } from './context/F1DataContext';
import './styles/global.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <F1DataProvider>
          <App />
        </F1DataProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
