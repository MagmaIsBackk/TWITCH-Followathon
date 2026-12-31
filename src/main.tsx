import { createRoot } from 'react-dom/client';
import { lazy, Suspense } from 'react';
import './style.css';
const Overlay = lazy(() => import('./Overlay'));
const App = lazy(() => import('./App'));
const isOverlay = location.pathname === '/overlay';
// The page background belongs to html (:root), not just body.
// Apply before the lazy component loads so OBS also stays transparent while loading.
document.documentElement.classList.toggle('overlay-page', isOverlay);
document.body.classList.toggle('overlay-page', isOverlay);
createRoot(document.getElementById('root')!).render(<Suspense fallback={null}>{isOverlay ? <Overlay/> : <App/>}</Suspense>);
