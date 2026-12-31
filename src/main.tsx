import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './i18n';
// Bundled, not fetched from a font CDN, so the app looks the same with no network.
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import './index.css';
import App from './App';
import Admin from './screens/Admin';
import PublicQueue from './screens/PublicQueue';

// The customer link, /q/<slug>, is its own small page. It never opens the salon's local data.
// BASE_URL is where the app is served from: "/" or a sub-path such as "/kainchi/".
const path = window.location.pathname.slice(import.meta.env.BASE_URL.length - 1);
const publicSlug = /^\/q\/([a-z0-9]+)\/?$/.exec(path)?.[1];
// The page for whoever runs Kainchi. Salon owners never see it.
const isAdminPage = /^\/admin\/?$/.test(path);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {publicSlug ? <PublicQueue slug={publicSlug} /> : isAdminPage ? <Admin /> : <App />}
  </StrictMode>,
);
