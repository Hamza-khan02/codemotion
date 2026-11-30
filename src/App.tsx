import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Landing } from './components/landing/Landing';
import { LogoMark } from './components/ui/Logo';

const Studio = lazy(() => import('./components/studio/Studio'));

type Route = 'landing' | 'studio';

function routeFromPath(): Route {
  return window.location.pathname.replace(/\/+$/, '').endsWith('/studio') ? 'studio' : 'landing';
}

function Boot() {
  return (
    <div className="boot" role="status" aria-label="Loading the studio">
      <LogoMark size={44} />
      <span>Loading studio…</span>
    </div>
  );
}

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromPath);

  useEffect(() => {
    const onPop = () => setRoute(routeFromPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((next: Route) => {
    const path = next === 'studio' ? '/studio' : '/';
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
    setRoute(next);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    document.title = route === 'studio' ? 'Studio — CODEMOTION' : 'CODEMOTION — Turn images into motion';
    document.body.classList.toggle('is-studio', route === 'studio');
  }, [route]);

  if (route === 'studio') {
    return (
      <Suspense fallback={<Boot />}>
        <Studio onHome={() => navigate('landing')} />
      </Suspense>
    );
  }
  return <Landing onOpenStudio={() => navigate('studio')} />;
}
