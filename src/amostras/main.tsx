// Formulário de amostras (link /amostras): página própria e leve, não carrega o sistema inteiro.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { AmostrasApp } from './AmostrasApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AmostrasApp />
  </StrictMode>,
);
