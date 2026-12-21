import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import {initAppTheme} from './lib/appTheme';

initAppTheme();

const isStandaloneApk =
  typeof navigator !== 'undefined' && /MatrixArenaAPK/i.test(navigator.userAgent || '');

if (!isStandaloneApk) {
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(<App />);
