import { useStore } from '../../state/store';
import { activeOwner, libraries, openLibrary } from '../../state/app';
import { navigate } from '../../state/router';
import { SITE_NAMES } from '../../import';
import { deleteLibrary } from '../../storage/db';
import { Button } from '../components/basics';
import { ImportPanel } from '../components/ImportPanel';
import { useTitle } from '../hooks';

export function Home() {
  useTitle('');
  const saved = useStore(libraries);
  const active = useStore(activeOwner);

  const remove = async (id: string, name: string) => {
    if (!confirm(`Remove ${name}’s games and puzzles from this browser? This can’t be undone.`)) return;
    await deleteLibrary(id);
    await openLibrary(id === active ? (saved.find((l) => l.id !== id)?.id ?? null) : active);
  };

  return (
    <div className="home">
      <div className="home-intro">
        <h1 className="display">Your blunders make the best puzzles.</h1>
        <p className="lede">
          Blunder Board goes through your own games, finds the moves that cost you, and lets you practise them until they stick.
        </p>
        <ol className="steps">
          <li><span className="step-number" aria-hidden="true">1</span><div><b>Import your games</b>From Lichess, Chess.com or a PGN file.</div></li>
          <li><span className="step-number" aria-hidden="true">2</span><div><b>Review one</b>See where it slipped, and what to play instead.</div></li>
          <li><span className="step-number" aria-hidden="true">3</span><div><b>Solve your blunders</b>The ones you miss come back a few days later.</div></li>
          <li><span className="step-number" aria-hidden="true">4</span><div><b>Find your leaks</b>The habits that cost you the most points.</div></li>
        </ol>
      </div>
      <div className="home-import stack">
        {saved.length > 0 && (
          <section className="card stack" aria-labelledby="continue-title">
            <h2 id="continue-title">Carry on with</h2>
            <ul className="library-list">
              {saved.map((library) => (
                <li key={library.id}>
                  <Button
                    look="secondary"
                    className="library-open"
                    onClick={() => void openLibrary(library.id).then(() => navigate('#/games'))}
                  >
                    <span className="ellipsis">{library.name}</span>
                    <span className="small">{SITE_NAMES[library.source]}</span>
                  </Button>
                  <Button look="quiet" small aria-label={`Remove ${library.name}`} onClick={() => void remove(library.id, library.name)}>Remove</Button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <ImportPanel />
      </div>
    </div>
  );
}
