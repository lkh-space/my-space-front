import { StrictMode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import * as ReactDOM from 'react-dom/client';
import './shared/i18n';
import { ErrorBoundary } from './shared/components/error/ErrorBoundary';
import { registerAppServiceWorker } from './shared/pwa';
import './styles.css';
import App from './app/app';

void registerAppServiceWorker();

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement,
);

root.render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
