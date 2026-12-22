import { useEffect, useRef, useState, type FormEvent } from 'react';
import { cleanUsername, importFromSite, saveAndOpen, SITE_NAMES, type Site } from '../../import';
import { openDemo } from '../../import/demo';
import { ImportError } from '../../import/errors';
import { MAX_PGN_GAMES, readPgnFile, recordsForPlayer, type PgnFile } from '../../import/pgn';
import { settings, updateSettings } from '../../state/app';
import { navigate } from '../../state/router';
import type { TimeClass } from '../../types';
import { Button, Choice, Notice, ProgressBar, Term } from './basics';

type Tab = Site | 'pgn';
type Busy = { text: string; done?: number; total?: number };

const TIME_CHOICES: { value: TimeClass | 'any'; label: string }[] = [
  { value: 'any', label: 'Any' },
  { value: 'bullet', label: 'Bullet' },
  { value: 'blitz', label: 'Blitz' },
  { value: 'rapid', label: 'Rapid' },
  { value: 'classical', label: 'Classical' },
  { value: 'daily', label: 'Daily' },
];

export function ImportPanel() {
  const saved = settings.get();
  const [tab, setTab] = useState<Tab>(saved.lastSite);
  const [username, setUsername] = useState(saved.lastUsername);
  const [count, setCount] = useState('50');
  const [timeClass, setTimeClass] = useState<TimeClass | 'any'>('any');
  const [pgnText, setPgnText] = useState('');
  const [pgnFile, setPgnFile] = useState<PgnFile | null>(null);
  const [player, setPlayer] = useState('');
  const [busy, setBusy] = useState<Busy | null>(null);
  const [error, setError] = useState<ImportError | null>(null);
  const abort = useRef<AbortController | null>(null);
  const wait = useCountdown(error?.retryAfter);

  useEffect(() => () => abort.current?.abort(), []);

  /** Runs an import with shared progress, cancel and error handling. */
  const run = async (text: string, job: (signal: AbortSignal) => Promise<void>) => {
    abort.current = new AbortController();
    setError(null);
    setBusy({ text });
    try {
      await job(abort.current.signal);
    } catch (cause) {
      if (cause instanceof ImportError) {
        if (cause.code !== 'cancelled') setError(cause);
      } else {
        console.error(cause);
        setError(new ImportError('server', 'Something unexpected happened while importing. Please try again.'));
      }
    } finally {
      setBusy(null);
    }
  };

  const loadFromSite = (event: FormEvent) => {
    event.preventDefault();
    if (tab === 'pgn') return;
    const name = cleanUsername(username);
    if (!name) {
      setError(new ImportError('empty', `Type your ${SITE_NAMES[tab]} username first.`));
      return;
    }
    setUsername(name);
    void run(`Asking ${SITE_NAMES[tab]} for games`, async (signal) => {
      let found = 0;
      await importFromSite(tab, name, {
        max: Number(count),
        timeClasses: timeClass === 'any' ? [] : [timeClass],
        signal,
        onProgress: (games, note) => {
          found = games ?? found;
          setBusy({ text: note ? `${note}. ${found} games so far` : `Loading games: ${found}`, done: found, total: Number(count) });
        },
      });
      updateSettings({ lastSite: tab, lastUsername: name });
      navigate('#/games');
    });
  };

  const readPgn = (text: string) =>
    run('Reading the PGN', async (signal) => {
      const file = await readPgnFile(text, (done, total) => setBusy({ text: `Reading game ${done} of ${total}`, done, total }), signal);
      const [first, second] = file.names;
      // One name in every game is clearly the user. Otherwise, ask.
      if (first && file.games.length > 1 && first.count === file.games.length && second?.count !== first.count) {
        await savePgn(file, first.name);
      } else {
        setPgnFile(file);
        setPlayer(first?.name ?? '');
      }
    });

  const savePgn = async (file: PgnFile, name: string) => {
    const games = await recordsForPlayer(file, name);
    if (!games.length) throw new ImportError('empty', 'These games don’t name the players, so we can’t tell which side is yours.');
    await saveAndOpen({ id: games[0].owner, source: 'pgn', name, updatedAt: Date.now() }, games);
    navigate('#/games');
  };

  const chooseFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setPgnText(text.length < 200_000 ? text : '');
    await readPgn(text);
  };

  return (
    <section className="card stack" aria-labelledby="import-title">
      <h2 id="import-title">Bring in your games</h2>
      <Choice
        label="Where are your games?"
        hideLabel
        value={tab}
        onChange={(next) => { setTab(next); setError(null); setPgnFile(null); }}
        options={[{ value: 'lichess', label: 'Lichess' }, { value: 'chesscom', label: 'Chess.com' }, { value: 'pgn', label: 'PGN' }]}
      />

      {tab !== 'pgn' && (
        <form className="stack" onSubmit={loadFromSite} noValidate>
          <div>
            <label className="field-label" htmlFor="username">{SITE_NAMES[tab]} username</label>
            <input
              id="username" className="input" value={username} onChange={(e) => setUsername(e.target.value)}
              autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={120}
              aria-invalid={error?.code === 'not-found' || undefined} aria-describedby={error ? 'import-error' : undefined}
            />
          </div>
          <Choice label="How many recent games?" value={count} onChange={setCount} options={['20', '50', '100', '200'].map((n) => ({ value: n, label: n }))} />
          <div>
            <Choice label="Time control" value={timeClass} onChange={setTimeClass} options={TIME_CHOICES} />
          </div>
          {!busy && <Button type="submit" look="primary" disabled={wait > 0}>{wait > 0 ? `Try again in ${wait}s` : 'Load my games'}</Button>}
        </form>
      )}

      {tab === 'pgn' && !pgnFile && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void readPgn(pgnText); }}>
          <div>
            <label className="field-label" htmlFor="pgn">Paste one or more games</label>
            <textarea id="pgn" className="textarea" value={pgnText} onChange={(e) => setPgnText(e.target.value)} spellCheck={false} placeholder={'[White "You"]\n[Black "Opponent"]\n\n1. e4 e5 2. Nf3 …'} />
            <p className="small muted"><Term name="PGN">PGN</Term> files of up to {MAX_PGN_GAMES} games work here.</p>
          </div>
          <div>
            <label className="field-label" htmlFor="pgn-file">Or choose a file</label>
            <input id="pgn-file" className="input" type="file" accept=".pgn,.txt,application/x-chess-pgn,text/plain" onChange={(e) => void chooseFile(e.target.files?.[0])} />
          </div>
          {!busy && <Button type="submit" look="primary">Read these games</Button>}
        </form>
      )}

      {tab === 'pgn' && pgnFile && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void run('Saving games', () => savePgn(pgnFile, player)); }}>
          <p>
            <strong>Found {pgnFile.games.length} {pgnFile.games.length === 1 ? 'game' : 'games'}.</strong>
            {pgnFile.skipped > 0 && ` Left out ${pgnFile.skipped} that couldn’t be read or weren’t standard chess.`}
            {pgnFile.dropped > 0 && ` Only the first ${MAX_PGN_GAMES} were read.`}
          </p>
          {pgnFile.names.length > 0 ? (
            <>
              <div>
                <label className="field-label" htmlFor="player">Which player are you?</label>
                <select id="player" className="select" value={player} onChange={(e) => setPlayer(e.target.value)}>
                  {pgnFile.names.map(({ name, count: games }) => <option key={name} value={name}>{name} ({games} {games === 1 ? 'game' : 'games'})</option>)}
                </select>
              </div>
              <Button type="submit" look="primary">Use these games</Button>
            </>
          ) : (
            <Notice tone="error">These games don’t name the players, so we can’t tell which side is yours. Add White and Black tags and try again.</Notice>
          )}
          <Button look="quiet" onClick={() => setPgnFile(null)}>Choose different games</Button>
        </form>
      )}

      {busy && (
        <div className="stack-tight" role="status">
          <span>{busy.text}</span>
          {busy.total && <ProgressBar value={busy.done ?? 0} max={busy.total} label="Import progress" />}
          <Button look="quiet" small onClick={() => abort.current?.abort()}>Cancel</Button>
        </div>
      )}
      {error && <div id="import-error"><Notice tone="error">{error.message}</Notice></div>}

      <div className="divider">or</div>
      <Button
        look="secondary"
        disabled={busy !== null}
        onClick={() => void run('Setting up the demo', async () => { await openDemo(); navigate('#/games'); })}
      >
        Try a demo
      </Button>
      <p className="small muted">No username needed. The demo uses real games with the names removed.</p>
    </section>
  );
}

/** Counts down to zero, once a second, from the given number of seconds. */
function useCountdown(seconds: number | undefined): number {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    setLeft(seconds ?? 0);
    if (!seconds) return;
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [seconds]);
  return left;
}
