import { useMemo, useState } from 'react';
import { formatTimeControl } from '../../import/timeControl';
import { activeOwner, libraries } from '../../state/app';
import { link } from '../../state/router';
import { useStore } from '../../state/store';
import { getAnalyses, getGames } from '../../storage/db';
import type { Color, GameRecord, Outcome, TimeClass } from '../../types';
import { Button, EmptyState, LinkButton, Loading, Notice } from '../components/basics';
import { BatchButton } from '../components/BatchButton';
import { loadLeaks } from '../leakData';
import { COLOUR, formatDate, opponentOf, OUTCOME, plural, TIME_CLASS } from '../format';
import { useData, useTitle } from '../hooks';

const PAGE = 50;

export function Games({ leak }: { leak?: string }) {
  useTitle('Games');
  const owner = useStore(activeOwner);
  const library = useStore(libraries).find((l) => l.id === owner);
  const data = useData(async () => {
    if (!owner) return null;
    const games = await getGames(owner);
    // Arriving from the Leak Finder: show only the games behind that leak.
    const behind = leak ? await gamesBehind(owner, leak) : undefined;
    return { games, behind, analyses: await getAnalyses(games.map((g) => g.key)) };
  }, [owner, leak]);

  if (data.status === 'loading') return <Loading label="Opening your games" />;
  if (data.status === 'error') throw data.error;
  if (!data.value?.games.length || !library) {
    return (
      <EmptyState title="No games yet" action={<LinkButton look="primary" href="#/">Import games</LinkButton>}>
        Bring in a few games from Lichess, Chess.com or a PGN file and they’ll appear here.
      </EmptyState>
    );
  }
  const { games, behind } = data.value;
  return <GameList key={leak} games={behind ? games.filter((g) => behind.ids.has(g.id)) : games} leakTitle={behind?.title} owner={library.id} analysed={new Set(data.value.analyses.keys())} name={library.name} />;
}

async function gamesBehind(owner: string, id: string) {
  const { report, analysed } = await loadLeaks(owner);
  const leak = report.leaks.find((l) => l.id === id);
  if (leak) return { title: leak.title, ids: new Set(leak.games.map((g) => g.id)) };
  // Linked from the statistics even when there are too few games to call it a leak.
  if (id === 'slipped-wins') return { title: 'Winning positions that got away', ids: new Set(analysed.slipped.map((g) => g.id)) };
  return undefined;
}

interface GameListProps {
  games: GameRecord[];
  analysed: Set<string>;
  name: string;
  owner: string;
  leakTitle?: string;
}

function GameList({ games, analysed, name, owner, leakTitle }: GameListProps) {
  const done = games.filter((g) => analysed.has(g.key)).length;
  const [outcome, setOutcome] = useState<Outcome | ''>('');
  const [color, setColor] = useState<Color | ''>('');
  const [timeClass, setTimeClass] = useState<TimeClass | ''>('');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE);

  const visible = useMemo(() => {
    const words = search.trim().toLowerCase();
    return games.filter((g) =>
      (!outcome || g.outcome === outcome) &&
      (!color || g.playerColor === color) &&
      (!timeClass || g.timeClass === timeClass) &&
      (!words || `${opponentOf(g).name} ${g.opening.name} ${g.opening.eco ?? ''}`.toLowerCase().includes(words)));
  }, [games, outcome, color, timeClass, search]);

  const timeClasses = [...new Set(games.map((g) => g.timeClass))];
  const clear = () => { setOutcome(''); setColor(''); setTimeClass(''); setSearch(''); };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="display">Pick a game to review</h1>
          <p className="muted">{name} · {plural(games.length, 'game')}, {done} analysed</p>
        </div>
        <div className="row">
          {!leakTitle && <BatchButton owner={owner} waiting={games.length - done} />}
          <LinkButton look="quiet" href="#/">Import more</LinkButton>
        </div>
      </div>

      {leakTitle && (
        <div className="leak-filter">
          <Notice title={leakTitle}>These are the games behind this leak. <a href="#/games">Show all games</a></Notice>
        </div>
      )}
      <div className="filters" role="group" aria-label="Filter games">
        <label className="grow">Search
          <input className="input" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Opponent or opening" />
        </label>
        <Filter label="Result" value={outcome} onChange={setOutcome} options={(['win', 'loss', 'draw'] as const).map((v) => [v, OUTCOME[v]])} />
        <Filter label="Colour" value={color} onChange={setColor} options={(['white', 'black'] as const).map((v) => [v, COLOUR[v]])} />
        <Filter label="Time control" value={timeClass} onChange={setTimeClass} options={timeClasses.map((v) => [v, TIME_CLASS[v]])} />
      </div>

      {visible.length === 0 ? (
        <EmptyState title="No games match" action={<Button look="primary" onClick={clear}>Clear filters</Button>}>
          Try a different result, colour or search.
        </EmptyState>
      ) : (
        <>
          <div className="games">
            <div className="game-head" aria-hidden="true">
              <span>Result</span><span>Opponent</span><span>You were</span><span>Opening</span><span>Time</span><span>Date</span><span>Review</span>
            </div>
            <ul className="games" style={{ boxShadow: 'none', borderRadius: 0 }}>
              {visible.slice(0, shown).map((game) => <GameRow key={game.id} game={game} analysed={analysed.has(game.key)} />)}
            </ul>
          </div>
          <p className="sr-only" role="status">{plural(visible.length, 'game')} shown</p>
          {visible.length > shown && (
            <div className="row center" style={{ marginTop: '1rem' }}>
              <Button onClick={() => setShown((n) => n + PAGE)}>Show more ({visible.length - shown} left)</Button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function GameRow({ game, analysed }: { game: GameRecord; analysed: boolean }) {
  const opponent = opponentOf(game);
  return (
    <li>
      <a className="game-row" href={link(['review', game.id])}>
        <span><span className={`result result-${game.outcome}`}>{OUTCOME[game.outcome]}</span></span>
        <span className="ellipsis"><span className="sr-only">against </span><strong>{opponent.name}</strong>{opponent.rating && <span className="muted num"> {opponent.rating}</span>}</span>
        <span className={`colour colour-${game.playerColor}`}>{COLOUR[game.playerColor]}</span>
        <span className="ellipsis" title={game.opening.name}>{game.opening.name}</span>
        <span className="num">{formatTimeControl(game)}</span>
        <span className="num">{formatDate(game.playedAt)}</span>
        <span className={analysed ? 'status-done' : 'muted'}>{analysed ? '✓ Analysed' : 'Not yet'}</span>
      </a>
    </li>
  );
}

function Filter<T extends string>({ label, value, options, onChange }: { label: string; value: T | ''; options: [T, string][]; onChange: (v: T | '') => void }) {
  return (
    <label>{label}
      <select className="select" value={value} onChange={(e) => onChange(e.target.value as T | '')}>
        <option value="">All</option>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}
