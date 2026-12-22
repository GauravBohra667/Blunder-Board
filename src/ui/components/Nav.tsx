import type { ReactNode } from 'react';
import { isDue } from '../../analysis/srs';
import { activeOwner } from '../../state/app';
import { useRoute } from '../../state/router';
import { useStore } from '../../state/store';
import { getPuzzles } from '../../storage/db';
import { useData } from '../hooks';

const icon = (path: ReactNode) => <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">{path}</svg>;

const LINKS = [
  { page: 'games', label: 'Games', also: ['review'], icon: icon(<path d="M3 3h14v3H3zM3 8.5h14v3H3zM3 14h14v3H3z" />) },
  { page: 'puzzles', label: 'Puzzles', also: ['solve'], icon: icon(<path d="M10 2a3 3 0 0 1 2.2 5L14 13H6l1.8-6A3 3 0 0 1 10 2zM5 14.5h10V18H5z" />) },
  { page: 'leaks', label: 'Leaks', also: [], icon: icon(<path d="M10 1.5s5.5 6.4 5.5 10.5a5.5 5.5 0 0 1-11 0C4.5 7.9 10 1.5 10 1.5z" />) },
  { page: 'settings', label: 'Settings', also: [], icon: icon(<path d="M3 4h6v2H3zM13 4h4v2h-4zM10 3h2v4h-2zM3 9h2v2H3zM9 9h8v2H9zM6 8h2v4H6zM3 14h8v2H3zM15 14h2v2h-2zM12 13h2v4h-2z" />) },
];

export function Nav() {
  const page = useRoute().path[0] ?? '';
  const owner = useStore(activeOwner);
  const due = useData(async () => (owner ? (await getPuzzles(owner)).filter((p) => isDue(p.review, Date.now())).length : 0), [owner]);
  const waiting = due.status === 'ready' ? due.value : 0;
  return (
    <nav className="nav" aria-label="Main">
      {LINKS.map((item) => (
        <a key={item.page} href={`#/${item.page}`} aria-current={page === item.page || item.also.includes(page) ? 'page' : undefined}>
          {item.icon}
          {item.label}
          {item.page === 'puzzles' && waiting > 0 && <span className="badge num">{waiting}<span className="sr-only"> due</span></span>}
        </a>
      ))}
    </nav>
  );
}
