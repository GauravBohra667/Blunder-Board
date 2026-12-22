import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { loadBatch } from '../engine/batch';
import { loadAppState } from '../state/app';
import { useRoute } from '../state/router';
import { Button, EmptyState, LinkButton, Loading } from './components/basics';
import { BatchStrip } from './components/BatchStrip';
import { Nav } from './components/Nav';
import { ShortcutDialog } from './components/Shortcuts';
import { Games } from './screens/Games';
import { Home } from './screens/Home';
import { Leaks } from './screens/Leaks';
import { Puzzles } from './screens/Puzzles';
import { Review } from './screens/Review';
import { Settings } from './screens/Settings';
import { Solve } from './screens/Solve';

export function App() {
  const [ready, setReady] = useState<boolean | 'failed'>(false);
  useEffect(() => {
    loadAppState().then(() => { setReady(true); void loadBatch(); }, () => setReady('failed'));
  }, []);

  return (
    <div className="app">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="logo" href="#/"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" />Blunder Board</a>
          <Nav />
        </div>
        <div className="checker" aria-hidden="true" />
        <BatchStrip />
      </header>
      <ShortcutDialog />
      <ErrorBoundary>
        {ready === true ? <Screen /> : ready === 'failed' ? <StorageBlocked /> : <main className="main"><Loading label="Setting up the board" /></main>}
      </ErrorBoundary>
      <footer className="footer">Your games stay in this browser. No accounts, no tracking.</footer>
    </div>
  );
}

function Screen() {
  const { path, query } = useRoute();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  const page = path[0] ?? '';

  // Moving to another screen puts keyboard and screen-reader users at its start.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [page]);

  return (
    <main id="main" className="main" tabIndex={-1} ref={main}>
      {route(page, path.slice(1), query)}
    </main>
  );
}

function route(page: string, args: string[], query: URLSearchParams): ReactNode {
  switch (page) {
    case '': return <Home />;
    case 'games': return <Games leak={query.get('leak') ?? undefined} />;
    case 'review': return <Review id={args[0] ?? ''} ply={args[1]} />;
    case 'puzzles': return <Puzzles />;
    case 'solve': return <Solve filter={{ set: query.get('set') ?? 'today', game: query.get('game') ?? undefined, phase: query.get('phase') ?? undefined }} />;
    case 'leaks': return <Leaks />;
    case 'settings': return <Settings />;
    default:
      return (
        <EmptyState title="That page isn’t here" action={<LinkButton look="primary" href="#/">Go to the start</LinkButton>}>
          The link may be old or mistyped.
        </EmptyState>
      );
  }
}

function StorageBlocked() {
  return (
    <main className="main">
      <EmptyState title="We can’t save anything" action={<Button look="primary" onClick={() => location.reload()}>Try again</Button>}>
        Your browser is blocking storage for this page, and Blunder Board needs it to keep your games. This usually happens in
        some private windows, or when site data is switched off.
      </EmptyState>
    </main>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch(error: unknown) {
    console.error(error);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="main">
        <EmptyState title="Something went wrong" action={<Button look="primary" onClick={() => location.reload()}>Reload the page</Button>}>
          That’s a blunder on our side. Your saved games and puzzles are safe.
        </EmptyState>
      </main>
    );
  }
}
