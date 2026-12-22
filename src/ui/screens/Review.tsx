import { useEffect, useMemo, useRef, useState } from 'react';
import { judgeGame, type JudgedMove } from '../../analysis/judge';
import { SKIP_TEXT, type SkipReason } from '../../analysis/puzzles';
import { fenAfter, replay } from '../../analysis/replay';
import { describeEval } from '../../analysis/winprob';
import { analyse, cachedAnalysis, cancelAnalysis, jobs, setOnScreen } from '../../engine/service';
import { formatTimeControl } from '../../import/timeControl';
import { makePuzzles } from '../../state/practice';
import { link, navigate } from '../../state/router';
import { useStore } from '../../state/store';
import { getGame, getGamePuzzles } from '../../storage/db';
import type { Color, GameAnalysis, GameRecord, Label } from '../../types';
import { Button, Choice, EmptyState, LinkButton, Loading, Notice, ProgressBar, Term } from '../components/basics';
import { Board, type Arrow } from '../components/Board';
import { EngineLine, type Preview } from '../components/EngineLine';
import { EvalBar } from '../components/EvalBar';
import { EvalGraph } from '../components/EvalGraph';
import { GLYPH, MoveList } from '../components/MoveList';
import { COLOUR, formatDate, moveNumber, OUTCOME, plural } from '../format';
import { useData, useKeys, useTitle } from '../hooks';

export function Review({ id, ply }: { id: string; ply?: string }) {
  const data = useData(async () => {
    const game = await getGame(id);
    if (!game) return undefined;
    const [analysis, puzzles] = await Promise.all([cachedAnalysis(game.key), getGamePuzzles(id)]);
    return { game, analysis, puzzleCount: puzzles.length };
  }, [id]);

  if (data.status === 'loading') return <Loading label="Opening the game" />;
  if (data.status === 'error') throw data.error;
  if (!data.value) {
    return (
      <EmptyState title="We can’t find that game" action={<LinkButton look="primary" href="#/games">See your games</LinkButton>}>
        It may have been removed, or it was saved in a different browser.
      </EmptyState>
    );
  }
  return <GameReview key={id} {...data.value} ply={ply} />;
}

function GameReview({ game, analysis, puzzleCount, ply: plyText }: { game: GameRecord; analysis?: GameAnalysis; puzzleCount: number; ply?: string }) {
  const { fens, ucis } = useMemo(() => replay(game), [game]);
  const job = useStore(jobs)[game.key];
  const [flipped, setFlipped] = useState(false);
  const [view, setView] = useState<'played' | 'better'>('played');
  const [preview, setPreview] = useState<Preview | null>(null);

  const last = fens.length - 1;
  const ply = Math.max(0, Math.min(last, Math.trunc(Number(plyText)) || 0));
  const opponentColor: Color = game.playerColor === 'white' ? 'black' : 'white';
  const orientation = flipped ? opponentColor : game.playerColor;
  const me = game[game.playerColor];
  const opponent = game[opponentColor];
  useTitle(`${me.name} vs ${opponent.name}`);

  // Opening a game starts its analysis. It carries on if the user looks elsewhere meanwhile.
  const start = () => void analyse(game).catch(() => {});
  useEffect(() => {
    setOnScreen(game.key);
    if (!analysis) start();
    return () => setOnScreen(null);
  }, [game.key]);

  const evals = analysis?.evals ?? (job?.status === 'running' ? job.evals : []);
  const mine = useMemo(() => judgeGame(game, evals).filter((m) => m.color === game.playerColor), [game, evals]);
  const marks = useMemo(() => new Map(mine.filter((m) => m.label).map((m) => [m.index, m])), [mine]);
  const blunders = useMemo(() => mine.filter((m) => m.label === 'blunder'), [mine]);
  const selected = marks.get(ply - 1);

  const boardArea = useRef<HTMLDivElement>(null);
  /** On a phone the board can be scrolled away when a move is picked further down. */
  const revealBoard = () => {
    const top = boardArea.current?.getBoundingClientRect().top ?? 0;
    if (top < -80) boardArea.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  const goTo = (next: number) => {
    revealBoard();
    setPreview(null);
    setView('played');
    navigate(link(['review', game.id, Math.max(0, Math.min(last, next))]), { replace: true });
  };
  const nextBlunder = blunders.find((m) => m.index + 1 > ply);
  const previousBlunder = blunders.findLast((m) => m.index + 1 < ply);

  useKeys((key) => {
    if (preview && (key === 'ArrowRight' || key === 'ArrowLeft')) {
      const step = preview.step + (key === 'ArrowRight' ? 1 : -1);
      if (step < 0) setPreview(null);
      else if (step <= preview.line.length) setPreview({ ...preview, step });
      return true;
    }
    if (key === 'Escape' && preview) return setPreview(null), true;
    if (key === 'ArrowRight') return goTo(ply + 1), true;
    if (key === 'ArrowLeft') return goTo(ply - 1), true;
    if (key === 'Home') return goTo(0), true;
    if (key === 'End') return goTo(last), true;
    if (key === 'n' && nextBlunder) return goTo(nextBlunder.index + 1), true;
    if (key === 'p' && previousBlunder) return goTo(previousBlunder.index + 1), true;
    if (key === 'f') return setFlipped((f) => !f), true;
  });

  // What the board shows: a clicked engine line, the position before a mistake, or the game itself.
  const board = useMemo(() => {
    if (preview) {
      let fen = preview.fen;
      for (const uci of preview.line.slice(0, preview.step)) fen = fenAfter(fen, uci);
      return { fen, lastMove: preview.line[preview.step - 1], arrows: [] as Arrow[] };
    }
    if (selected && view === 'better') {
      const best = evals[ply - 1]?.pv[0];
      return { fen: fens[ply - 1], lastMove: ucis[ply - 2], arrows: best ? [{ uci: best, kind: 'best' } as Arrow] : [] };
    }
    const reply = selected && evals[ply]?.pv[0];
    return { fen: fens[ply], lastMove: ucis[ply - 1], arrows: reply ? [{ uci: reply, kind: 'reply' } as Arrow] : [] };
  }, [preview, selected, view, evals, ply, fens, ucis]);
  const barEval = preview ? undefined : evals[selected && view === 'better' ? ply - 1 : ply];

  const players = [
    { color: opponentColor, ...opponent },
    { color: game.playerColor, ...me },
  ];
  if (flipped) players.reverse();

  return (
    <div className="review">
      <div className="review-board" ref={boardArea}>
        <PlayerStrip {...players[0]} clock={clockAt(game, players[0].color, ply)} />
        <div className="board-row">
          <EvalBar evaluation={barEval} orientation={orientation} />
          <Board fen={board.fen} orientation={orientation} lastMove={board.lastMove} arrows={board.arrows} />
        </div>
        <PlayerStrip {...players[1]} clock={clockAt(game, players[1].color, ply)} />
        <div className="controls" role="group" aria-label="Move through the game">
          <Button small onClick={() => goTo(0)} disabled={ply === 0 && !preview} aria-label="Go to the start" title="Start (Home)">|◀</Button>
          <Button small onClick={() => goTo(ply - 1)} disabled={ply === 0} aria-label="Previous move" title="Previous (←)">◀</Button>
          <Button small onClick={() => goTo(ply + 1)} disabled={ply === last} aria-label="Next move" title="Next (→)">▶</Button>
          <Button small onClick={() => goTo(last)} disabled={ply === last} aria-label="Go to the end" title="End (End)">▶|</Button>
          <Button small onClick={() => setFlipped(!flipped)} title="Flip board (F)">Flip</Button>
        </div>
      </div>

      <div className="review-side stack">
        <header>
          <h1 className="review-title">{OUTCOME[game.outcome]} against {opponent.name}</h1>
          <p className="muted">
            {game.opening.name} · {formatTimeControl(game)} · {formatDate(game.playedAt)}
            {game.url && <> · <a href={game.url} target="_blank" rel="noreferrer">Original game</a></>}
          </p>
        </header>

        {!analysis && job?.status === 'running' && (
          <section className="card stack-tight progress-card" aria-label="Analysis progress">
            <div className="row between">
              <strong>Checking move {Math.max(0, job.evals.length - 1)} of {job.total - 1}</strong>
              <Button look="quiet" small onClick={() => cancelAnalysis(game.key)}>Cancel</Button>
            </div>
            <ProgressBar value={job.evals.length} max={job.total} label="Analysis progress" />
            <p className="small muted">You can step through the game while the <Term name="engine" /> works.</p>
          </section>
        )}
        {!analysis && job?.status === 'failed' && (
          <>
            <Notice tone="error" title="The analysis stopped">{job.message} Your browser may be low on memory.</Notice>
            <Button look="primary" onClick={start}>Try again</Button>
          </>
        )}
        {!analysis && !job && (
          <section className="card stack">
            <p>This game hasn’t been analysed yet. It usually takes a minute or two, and only has to happen once.</p>
            <Button look="primary" onClick={start}>Analyse this game</Button>
          </section>
        )}

        {analysis && <Summary marks={mine} />}
        {analysis && blunders.length > 0 && <PuzzleOffer game={game} analysis={analysis} existing={puzzleCount} />}

        {(blunders.length > 0 || analysis) && (
          <BlunderPicker blunders={blunders} sans={game.sans} ply={ply} onSelect={(index) => goTo(index + 1)} />
        )}

        {selected && (
          <section className={`card stack coach coach-${selected.label}`} aria-live="polite">
            <div>
              <h2>
                {moveNumber(ply)} {game.sans[ply - 1]}{GLYPH[selected.label!]} was {selected.label === 'inaccuracy' ? 'an' : 'a'}{' '}
                <Term name={selected.label!} />
              </h2>
              <p>
                Your <Term name="winning chance" /> fell from <strong className="num">{Math.round(selected.winBefore)}%</strong> to{' '}
                <strong className="num">{Math.round(selected.winAfter)}%</strong>. {describeEval(evals[ply])}.
              </p>
            </div>
            <Choice
              label="Show on the board"
              hideLabel
              value={view}
              onChange={(next) => { setView(next); setPreview(null); }}
              options={[{ value: 'played', label: 'What you played' }, { value: 'better', label: 'What was better' }]}
            />
            {view === 'played' ? (
              evals[ply].pv.length > 0 ? (
                <div>
                  <h3>How it gets punished</h3>
                  <EngineLine id="punish" fen={fens[ply]} line={evals[ply].pv} preview={preview} onPreview={setPreview} />
                </div>
              ) : <p>The game ended here.</p>
            ) : (
              <div>
                <h3>Better was</h3>
                <EngineLine id="best" fen={fens[ply - 1]} line={evals[ply - 1].pv} preview={preview} onPreview={setPreview} />
              </div>
            )}
            {preview ? (
              <Button look="quiet" small onClick={() => setPreview(null)}>Back to the game</Button>
            ) : (
              <p className="small muted">Click a move in the line to see it on the board.</p>
            )}
          </section>
        )}

        <section className="card moves-card">
          <EvalGraph evals={evals} total={fens.length} side={game.playerColor} sans={game.sans} marks={mine} ply={ply} onSelect={goTo} />
          <MoveList sans={game.sans} blackFirst={fens[0].split(' ')[1] === 'b'} marks={marks} ply={preview ? -1 : ply} onSelect={goTo} />
        </section>
      </div>
    </div>
  );
}

function PlayerStrip({ name, rating, color, clock }: { name: string; rating?: number; color: Color; clock: number | null }) {
  return (
    <div className="player">
      <span className={`colour colour-${color}`}><span className="sr-only">{COLOUR[color]}: </span><strong>{name}</strong></span>
      {rating && <span className="muted num">{rating}</span>}
      {clock !== null && <span className="clock num" aria-label={`Clock ${formatClock(clock)}`}>{formatClock(clock)}</span>}
    </div>
  );
}

/** Time left for one side after the given number of half-moves. */
function clockAt(game: GameRecord, color: Color, ply: number): number | null {
  const { fens } = replay(game);
  for (let i = ply - 1; i >= 0; i--) {
    if ((fens[i].split(' ')[1] === 'w') === (color === 'white')) return game.clocks?.[i] ?? null;
  }
  return game.clocks ? (game.initial ?? null) : null;
}

function formatClock(seconds: number): string {
  const whole = Math.floor(seconds);
  const pad = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(whole / 3600);
  const text = `${hours ? pad(Math.floor(whole / 60) % 60) : Math.floor(whole / 60)}:${pad(whole % 60)}`;
  return hours ? `${hours}:${text}` : text;
}

function Summary({ marks }: { marks: JudgedMove[] }) {
  const count = (label: Label) => marks.filter((m) => m.label === label).length;
  return (
    <dl className="summary">
      {(['blunder', 'mistake', 'inaccuracy'] as const).map((label) => (
        <div key={label} className={`summary-item summary-${label}`}>
          <dd className="display num">{count(label)}</dd>
          <dt><span aria-hidden="true">{GLYPH[label]} </span><Term name={label}>{plural(count(label), label, label === 'inaccuracy' ? 'inaccuracies' : `${label}s`).replace(/^\d+ /, '')}</Term></dt>
        </div>
      ))}
    </dl>
  );
}

/** The next step after a review: practise what went wrong. */
function PuzzleOffer({ game, analysis, existing }: { game: GameRecord; analysis: GameAnalysis; existing: number }) {
  const [skipped, setSkipped] = useState<SkipReason[] | null>(null);
  const href = link(['solve'], { set: 'game', game: game.id });
  if (existing > 0) return <LinkButton look="primary" href={href}>Practise {existing === 1 ? 'the puzzle' : `the ${existing} puzzles`} from this game</LinkButton>;
  if (skipped) {
    return (
      <Notice title="No good puzzles in this one">
        We left the {skipped.length === 1 ? 'blunder' : 'blunders'} out because {[...new Set(skipped)].map((r) => SKIP_TEXT[r]).join(', or ')}.{' '}
        <a href="#/games">Pick another game</a>
      </Notice>
    );
  }
  const make = async () => {
    const made = await makePuzzles(game, analysis);
    if (made.count) navigate(href);
    else setSkipped(made.skipped);
  };
  return <Button look="primary" onClick={() => void make()}>Turn my blunders into puzzles</Button>;
}

function BlunderPicker({ blunders, sans, ply, onSelect }: { blunders: JudgedMove[]; sans: string[]; ply: number; onSelect: (index: number) => void }) {
  if (!blunders.length) {
    return (
      <div className="stack jump">
        <Notice tone="good" title="No blunders in this game">Nothing cost you 15 points or more. Nicely played.</Notice>
        <div><LinkButton look="primary" href="#/games">Pick another game</LinkButton></div>
      </div>
    );
  }
  return (
    <section className="stack-tight jump">
      <h2>Jump to a blunder</h2>
      <div className="row">
        {blunders.map((m) => (
          <Button key={m.index} small aria-pressed={ply === m.index + 1} className="blunder-chip num" onClick={() => onSelect(m.index)}>
            {moveNumber(m.index + 1)} {sans[m.index]}?? <span className="blunder-drop">−{Math.round(m.winBefore) - Math.round(m.winAfter)}%</span>
          </Button>
        ))}
      </div>
    </section>
  );
}
