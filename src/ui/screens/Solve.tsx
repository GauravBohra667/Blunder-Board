import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Chess } from 'chess.js';
import { checkAnswer, type Verdict } from '../../analysis/answer';
import { hintsFor } from '../../analysis/puzzles';
import { fenAfter } from '../../analysis/replay';
import type { PuzzleResult } from '../../analysis/srs';
import { engine } from '../../engine/browser';
import { NODES, PRIORITY } from '../../engine/service';
import { activeOwner } from '../../state/app';
import { finishPuzzle, pickPuzzles, type PuzzleFilter } from '../../state/practice';
import { link } from '../../state/router';
import { useStore } from '../../state/store';
import { getGame, getPuzzles } from '../../storage/db';
import type { GameRecord, Puzzle } from '../../types';
import { Button, Choice, EmptyState, LinkButton, Loading, Notice, Term } from '../components/basics';
import { Board, type Arrow } from '../components/Board';
import { EngineLine, type Preview } from '../components/EngineLine';
import { COLOUR, formatDate, opponentOf, plural } from '../format';
import { useKeys, useTitle } from '../hooks';
import { playSound } from '../sound';

/** One sitting: a fixed list of puzzles, solved one after another. */
export function Solve({ filter }: { filter: PuzzleFilter }) {
  useTitle('Solve');
  const owner = useStore(activeOwner);
  const [queue, setQueue] = useState<Puzzle[] | null>(null);
  const [at, setAt] = useState(0);
  const [results, setResults] = useState<PuzzleResult[]>([]);
  const [round, setRound] = useState(0);
  const key = JSON.stringify([owner, filter, round]);

  useEffect(() => {
    let current = true;
    setQueue(null);
    setAt(0);
    setResults([]);
    void (owner ? getPuzzles(owner) : Promise.resolve([])).then((all) => current && setQueue(pickPuzzles(all, filter)));
    return () => {
      current = false;
    };
  }, [key]);

  if (!queue) return <Loading label="Setting up the board" />;
  if (!queue.length) {
    return (
      <EmptyState title="Nothing to solve here" action={<LinkButton look="primary" href="#/puzzles">Back to puzzles</LinkButton>}>
        There are no puzzles in this set right now. Review a game with a blunder in it to make some.
      </EmptyState>
    );
  }
  if (at >= queue.length) return <Finished results={results} onAgain={() => setRound(round + 1)} />;
  return (
    <SolveOne
      key={queue[at].id}
      puzzle={queue[at]}
      position={`${at + 1} of ${queue.length}`}
      isLast={at === queue.length - 1}
      onResult={(result) => setResults((all) => [...all, result])}
      onNext={() => { setAt(at + 1); scrollTo(0, 0); }}
    />
  );
}

function Finished({ results, onAgain }: { results: PuzzleResult[]; onAgain: () => void }) {
  const clean = results.filter((r) => r === 'clean').length;
  const missed = results.filter((r) => r === 'missed').length;
  const helped = results.length - clean - missed;
  const parts = [`${clean} first try`, helped && `${helped} with a hint`, missed && `${missed} missed`].filter(Boolean).join(', ');
  return (
    <EmptyState
      title={missed ? 'Good session' : 'Clean sheet!'}
      action={
        <>
          <LinkButton look="primary" href="#/games">Review another game</LinkButton>
          <Button look="quiet" onClick={onAgain}>Go again</Button>
        </>
      }
    >
      {plural(results.length, 'puzzle')}: {parts}.{' '}
      {missed + helped > 0 ? 'The ones you missed or needed help with will come back in a few days.' : 'You found every move by yourself.'}
    </EmptyState>
  );
}

type Stage = 'solving' | 'checking' | 'solved' | 'shown';

function SolveOne({ puzzle, position, isLast, onResult, onNext }: {
  puzzle: Puzzle;
  position: string;
  isLast: boolean;
  onResult: (result: PuzzleResult) => void;
  onNext: () => void;
}) {
  const [stage, setStage] = useState<Stage>('solving');
  const [hints, setHints] = useState(0);
  const [wrong, setWrong] = useState<{ san: string; verdict: Verdict } | null>(null);
  const [answer, setAnswer] = useState<{ uci: string; san: string; verdict: Verdict } | null>(null);
  const [engineProblem, setEngineProblem] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [view, setView] = useState<'better' | 'played'>('better');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [game, setGame] = useState<GameRecord>();
  const missed = useRef(false);
  const next = useRef<HTMLButtonElement>(null);
  const alive = useRef(true);
  const putBack = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hintTexts = useMemo(() => hintsFor(puzzle), [puzzle]);
  const best = puzzle.candidates[0];
  const over = stage === 'solved' || stage === 'shown';

  useEffect(() => {
    alive.current = true;
    void getGame(puzzle.gameId).then((g) => alive.current && setGame(g));
    return () => {
      alive.current = false;
    };
  }, [puzzle.gameId]);
  useEffect(() => {
    if (over) next.current?.focus({ preventScroll: true });
  }, [over]);

  const finish = (result: PuzzleResult) => {
    onResult(result);
    void finishPuzzle(puzzle, result);
  };

  const tryMove = async (uci: string) => {
    // While a wrong move is still being shown, a new answer is already welcome.
    if (stage !== 'solving' && !wrong) return;
    clearTimeout(putBack.current);
    const san = new Chess(puzzle.fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
    playSound('move');
    setStage('checking');
    setWrong(null);
    setEngineProblem(false);
    let verdict: Verdict;
    try {
      verdict = await checkAnswer(puzzle, uci, engine, { nodes: NODES.standard, priority: PRIORITY.answer });
    } catch {
      if (!alive.current) return;
      setEngineProblem(true);
      setStage('solving');
      setResetKey((k) => k + 1);
      return;
    }
    if (!alive.current) return;
    if (verdict.result === 'wrong') {
      missed.current = true;
      playSound('wrong');
      setWrong({ san, verdict });
      // Leave the move on the board for a moment before putting the piece back.
      putBack.current = setTimeout(() => {
        if (!alive.current) return;
        setResetKey((k) => k + 1);
        setStage('solving');
      }, 500);
      return;
    }
    playSound('right');
    setAnswer({ uci, san, verdict });
    setStage('solved');
    finish(missed.current ? 'missed' : hints > 0 ? 'helped' : 'clean');
  };

  const showSolution = () => {
    if (stage !== 'solving') return;
    missed.current = true;
    setWrong(null);
    setStage('shown');
    finish('missed');
  };
  const showHint = () => stage === 'solving' && setHints((n) => Math.min(2, n + 1));

  useKeys((key) => {
    if (over && (key === 'Enter' || key === 'n' || key === 'ArrowRight')) return onNext(), true;
    if (over && key === 'b') return setView('better'), setPreview(null), true;
    if (over && key === 'g') return setView('played'), setPreview(null), true;
    if (key === 'h') return showHint(), true;
    if (key === 's') return showSolution(), true;
  });

  // After solving, their own answer is what gets shown when it wasn't the engine's favourite.
  const shown = answer?.verdict.result === 'good' ? answer.uci : best.uci;
  const board = useMemo(() => {
    if (!over) return { fen: puzzle.fen, lastMove: puzzle.lastUci, arrows: [] as Arrow[] };
    if (preview) {
      let fen = preview.fen;
      for (const uci of preview.line.slice(0, preview.step)) fen = fenAfter(fen, uci);
      return { fen, lastMove: preview.line[preview.step - 1], arrows: [] };
    }
    if (view === 'played') {
      const reply = puzzle.refutation[0];
      return { fen: fenAfter(puzzle.fen, puzzle.playedUci), lastMove: puzzle.playedUci, arrows: reply ? [{ uci: reply, kind: 'reply' } as Arrow] : [] };
    }
    return { fen: fenAfter(puzzle.fen, shown), lastMove: shown, arrows: [] };
  }, [over, preview, view, puzzle, shown]);

  const playedFen = fenAfter(puzzle.fen, puzzle.playedUci);
  const side = COLOUR[puzzle.color];

  return (
    <div className="review solve">
      <div className="review-board">
        <div className="solve-turn">
          <span className={`colour colour-${puzzle.color}`}><strong>You’re {side}. Find a better move.</strong></span>
          <span className="muted num">Puzzle {position}</span>
        </div>
        <Board
          fen={board.fen} orientation={puzzle.color} lastMove={board.lastMove} arrows={board.arrows}
          rings={!over && hints >= 2 && hintTexts[1].square ? [hintTexts[1].square] : []}
          onMove={stage === 'solving' ? (uci) => void tryMove(uci) : undefined}
          resetKey={resetKey}
        />
      </div>

      <div className="review-side stack">
        <header className="solve-head">
          <h1 className={`display ${over ? '' : 'solving'}`}>{over ? (stage === 'solved' ? 'That’s the move' : 'Here’s the idea') : 'You went wrong here'}</h1>
          {game && (
            <p className="muted">
              Move {Math.ceil((puzzle.ply + 1) / 2)} against {opponentOf(game).name} · {formatDate(game.playedAt)}
            </p>
          )}
        </header>

        {!over && (
          <section className="card stack" aria-live="polite">
            {stage === 'checking' && !wrong && <p><strong>Checking your move…</strong></p>}
            {stage !== 'checking' && !wrong && hints === 0 && !engineProblem && (
              <p>This is from your own game. Your move here cost you {Math.round(puzzle.winBefore - puzzle.winAfter)} points of <Term name="winning chance" />. What should you have played?</p>
            )}
            {engineProblem && <Notice tone="error" title="We couldn’t check that move">The engine didn’t respond. Try the move again.</Notice>}
            {wrong && (
              <Notice tone="error" title={wrong.verdict.repeated ? `${wrong.san} is what you played in the game` : `${wrong.san} isn’t quite it`}>
                {wrong.verdict.win !== undefined && !wrong.verdict.repeated
                  ? `It leaves you with a ${Math.round(wrong.verdict.win)}% winning chance. There’s a move that keeps ${Math.round(best.win)}%.`
                  : 'There’s something better. Have another look.'}
              </Notice>
            )}
            {hints > 0 && (
              <ol className="hints">
                {hintTexts.slice(0, hints).map((hint) => <li key={hint.text}>{hint.text}</li>)}
              </ol>
            )}
            <div className="row">
              <Button onClick={showHint} disabled={hints >= 2 || stage !== 'solving'} title="Hint (H)">
                {hints === 0 ? 'Give me a hint' : hints === 1 ? 'Another hint' : 'No more hints'}
              </Button>
              <Button look="quiet" onClick={showSolution} disabled={stage !== 'solving'} title="Solution (S)">Show the solution</Button>
            </div>
          </section>
        )}

        {over && (
          <>
            <section className="card stack">
              {answer?.verdict.result === 'good' && <p><strong>{answer.san} works.</strong> The engine slightly prefers {best.san}, but yours is about as good.</p>}
              <table className="compare">
                <thead><tr><th scope="col"><span className="sr-only">Which</span></th><th scope="col">Move</th><th scope="col">Winning chance</th></tr></thead>
                <tbody>
                  {answer?.verdict.result === 'good' && <CompareRow label="Your answer" san={answer.san} win={answer.verdict.win ?? best.win} good />}
                  <CompareRow label="Best move" san={best.san} win={best.win} good />
                  <CompareRow label="In the game" san={puzzle.playedSan} win={puzzle.winAfter} />
                </tbody>
              </table>
              <Choice
                label="Show on the board" hideLabel value={view}
                onChange={(v) => { setView(v); setPreview(null); }}
                options={[{ value: 'better', label: 'The better move' }, { value: 'played', label: 'Your game move' }]}
              />
              {view === 'better' ? (
                <div>
                  <h2>Why {best.san} works</h2>
                  <EngineLine id="best" fen={puzzle.fen} line={best.eval.pv} preview={preview} onPreview={setPreview} />
                </div>
              ) : (
                <div>
                  <h2>What {puzzle.playedSan} allowed</h2>
                  {puzzle.refutation.length ? <EngineLine id="punish" fen={playedFen} line={puzzle.refutation} preview={preview} onPreview={setPreview} /> : <p>It ended the game.</p>}
                </div>
              )}
              <p className="small muted">Click the moves to play through the line.</p>
            </section>
            <div className="row">
              <button ref={next} type="button" className="btn btn-primary" onClick={onNext}>{isLast ? 'Finish' : 'Next puzzle'}</button>
              <LinkButton look="quiet" href={link(['review', puzzle.gameId, puzzle.ply + 1])}>See it in the game</LinkButton>
            </div>
            {stage === 'shown' || missed.current ? <p className="muted">Saved for later: this one comes back tomorrow.</p> : hints > 0 ? <p className="muted">Solved with a hint, so it comes back in a few days.</p> : null}
          </>
        )}
        {!over && <TypedMove fen={puzzle.fen} disabled={stage === 'checking' && !wrong} onMove={(uci) => void tryMove(uci)} />}
        {!over && <p className="muted small">Any move that’s nearly as good as the best one counts.</p>}
      </div>
    </div>
  );
}

function CompareRow({ label, san, win, good }: { label: string; san: string; win: number; good?: boolean }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td><strong>{san}</strong></td>
      <td>
        <span className="meter-cell">
          <span className="num">{Math.round(win)}%</span>
          <span className="meter" aria-hidden="true"><span className={good ? 'meter-good' : 'meter-bad'} style={{ width: `${win}%` }} /></span>
        </span>
      </td>
    </tr>
  );
}

/** Lets people play without a mouse or touch screen. */
function TypedMove({ fen, disabled, onMove }: { fen: string; disabled: boolean; onMove: (uci: string) => void }) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const chess = new Chess(fen);
    try {
      const move = chess.move(text.trim());
      setText('');
      setProblem('');
      onMove(move.lan);
    } catch {
      setProblem(text.trim() ? `“${text.trim()}” isn’t a legal move here.` : 'Type a move such as Nf3 or e2e4.');
    }
  };
  return (
    <form className="typed-move" onSubmit={submit}>
      <label htmlFor="typed-move" className="small muted">Or type a move</label>
      <input id="typed-move" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Nf3" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={8} aria-describedby={problem ? 'typed-problem' : undefined} />
      <Button type="submit" small disabled={disabled}>Play</Button>
      {problem && <span id="typed-problem" className="small" role="alert">{problem}</span>}
    </form>
  );
}
