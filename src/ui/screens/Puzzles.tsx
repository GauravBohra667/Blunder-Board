import { blunderTrend, recentDays, streak } from '../../analysis/progress';
import { dayKey, isDue } from '../../analysis/srs';
import { ActivityChart, TrendChart } from '../components/ProgressCharts';
import { puzzlesToPgn } from '../../storage/puzzlePgn';
import { download } from '../download';
import { activeOwner } from '../../state/app';
import { SESSION_SIZE, unmadePuzzles } from '../../state/practice';
import { link } from '../../state/router';
import { useStore } from '../../state/store';
import { addPuzzles, getActivity, getAnalyses, getGames, getPuzzles } from '../../storage/db';
import type { Phase, Puzzle } from '../../types';
import { dataChanged } from '../../state/app';
import { Button, EmptyState, LinkButton, Loading } from '../components/basics';
import { formatDate, opponentOf, plural } from '../format';
import { useData, useTitle } from '../hooks';

const PHASES: [Phase, string][] = [['opening', 'Opening'], ['middlegame', 'Middlegame'], ['endgame', 'Endgame']];

export function Puzzles() {
  useTitle('Puzzles');
  const owner = useStore(activeOwner);
  const data = useData(async () => {
    if (!owner) return null;
    const [games, puzzles, unmade, activity] = await Promise.all([getGames(owner), getPuzzles(owner), unmadePuzzles(owner), getActivity()]);
    return { games, puzzles, unmade, activity, trend: blunderTrend(games, await getAnalyses(games.map((g) => g.key))) };
  }, [owner]);

  if (data.status === 'loading') return <Loading label="Setting out your puzzles" />;
  if (data.status === 'error') throw data.error;
  if (!data.value?.games.length) {
    return (
      <EmptyState title="No puzzles yet" action={<LinkButton look="primary" href="#/">Import games</LinkButton>}>
        Puzzles come from your own games. Import a few to begin.
      </EmptyState>
    );
  }
  const { games, puzzles, unmade, activity, trend } = data.value;
  const make = async () => {
    await addPuzzles(unmade);
    dataChanged();
  };
  const makeButton = (look: 'primary' | 'secondary') => (
    <Button look={look} onClick={() => void make()}>Turn my blunders into {plural(unmade.length, 'puzzle')}</Button>
  );

  if (!puzzles.length) {
    return (
      <EmptyState title={unmade.length ? 'Your puzzles are ready to make' : 'No puzzles yet'} action={unmade.length ? makeButton('primary') : <LinkButton look="primary" href="#/games">Pick a game</LinkButton>}>
        {unmade.length
          ? 'Your analysed games have blunders worth practising.'
          : 'Review a game first. Any blunders in it can become puzzles.'}
      </EmptyState>
    );
  }

  const now = Date.now();
  const due = puzzles.filter((p) => isDue(p.review, now));
  const fresh = puzzles.filter((p) => p.review.status === 'new');
  const learning = puzzles.filter((p) => p.review.status === 'learning');
  const done = puzzles.filter((p) => p.review.status === 'done');
  const today = due.length + fresh.length;
  const nextDue = Math.min(...learning.map((p) => p.review.due ?? Infinity));
  const byGame = games.map((game) => ({ game, own: puzzles.filter((p) => p.gameId === game.id) })).filter((g) => g.own.length);

  const run = streak(activity, now);
  const exportPgn = () => download(puzzlesToPgn(puzzles, new Map(games.map((g) => [g.id, g]))), `blunder-board-puzzles-${dayKey(now)}.pgn`, 'application/x-chess-pgn');

  return (
    <div className="stack">
      <div className="page-head">
        <h1 className="display">Solve your blunders</h1>
        {unmade.length > 0 && makeButton('secondary')}
      </div>

      <section className="card today">
        <div>
          <h2>{today ? 'Ready for you now' : 'You’re all caught up'}</h2>
          <p>
            {today
              ? [due.length && `${due.length} back for another go`, fresh.length && `${fresh.length} new`].filter(Boolean).join(', ')
              : Number.isFinite(nextDue) ? `Your next puzzle comes back on ${formatDate(nextDue)}.` : 'Review another game to find more.'}
          </p>
        </div>
        {today
          ? <LinkButton look="primary" href={link(['solve'], { set: 'today' })}>Solve {plural(Math.min(today, SESSION_SIZE), 'puzzle')}</LinkButton>
          : <LinkButton look="primary" href="#/games">Review another game</LinkButton>}
      </section>

      <dl className="tiles">
        <Tile label="Day streak" value={run.days} note={run.doneToday ? 'Done for today' : run.days ? 'Solve one today to keep it' : 'Solve one to start'} />
        <Tile label="New" value={fresh.length} />
        <Tile label="Coming back" value={learning.length} />
        <Tile label="Solved" value={done.length} />
      </dl>

      <div className="two">
        <section className="card" aria-label="Puzzles each day"><ActivityChart days={recentDays(activity, now)} /></section>
        {trend.length > 1 && <section className="card" aria-label="Blunders per game"><TrendChart trend={trend} /></section>}
      </div>

      <section className="card stack">
        <h2>Practise one kind</h2>
        <div className="row">
          {PHASES.map(([phase, label]) => <SetLink key={phase} label={label} puzzles={puzzles.filter((p) => p.phase === phase)} query={{ set: 'phase', phase }} />)}
          <SetLink label="Time trouble" puzzles={puzzles.filter((p) => p.timeTrouble)} query={{ set: 'time-trouble' }} />
          <SetLink label="Everything" puzzles={puzzles} query={{ set: 'all' }} />
        </div>
      </section>

      <section className="stack-tight">
        <div className="row between">
          <h2>By game</h2>
          <Button look="quiet" small onClick={exportPgn}>Export puzzles as PGN</Button>
        </div>
        <ul className="games">
          {byGame.map(({ game, own }) => (
            <li key={game.id}>
              <a className="puzzle-row" href={link(['solve'], { set: 'game', game: game.id })}>
                <span className="ellipsis"><strong>{opponentOf(game).name}</strong> <span className="muted">{game.opening.name}</span></span>
                <span className="num">{plural(own.length, 'puzzle')}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function SetLink({ label, puzzles, query }: { label: string; puzzles: Puzzle[]; query: Record<string, string> }) {
  if (!puzzles.length) return null;
  return <LinkButton look="quiet" small href={link(['solve'], query)}>{label} <span className="num">({puzzles.length})</span></LinkButton>;
}

export function Tile({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="tile">
      <dt>{label}</dt>
      <dd className="display num">{value}</dd>
      {note && <dd className="small muted">{note}</dd>}
    </div>
  );
}
