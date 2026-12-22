import { useState } from 'react';
import { SITE_NAMES } from '../../import';
import { loadAppState, settings, updateSettings, type BoardTheme, type Strength } from '../../state/app';
import { useStore } from '../../state/store';
import { BackupError, exportBackup, importBackup, parseBackup } from '../../storage/backup';
import { destroyDb } from '../../storage/db';
import { dayKey } from '../../analysis/srs';
import { Button, Choice, Notice, Term } from '../components/basics';
import { Board } from '../components/Board';
import { ShortcutList } from '../components/Shortcuts';
import { download } from '../download';
import { plural } from '../format';
import { useTitle } from '../hooks';
import { playSound } from '../sound';

const THEMES: { value: BoardTheme; label: string }[] = [{ value: 'walnut', label: 'Walnut' }, { value: 'green', label: 'Club green' }, { value: 'newsprint', label: 'Newsprint' }];
const STRENGTHS: { value: Strength; label: string }[] = [{ value: 'quick', label: 'Quick' }, { value: 'standard', label: 'Standard' }, { value: 'deep', label: 'Deep' }];

export function Settings() {
  useTitle('Settings');
  const current = useStore(settings);
  const [message, setMessage] = useState<{ tone: 'good' | 'error'; text: string } | null>(null);

  const save = async () => {
    const backup = await exportBackup();
    download(JSON.stringify(backup), `blunder-board-backup-${dayKey(Date.now())}.json`, 'application/json');
    setMessage({ tone: 'good', text: `Saved ${plural(backup.games.length, 'game')} and ${plural(backup.puzzles.length, 'puzzle')} to a file.` });
  };
  const restore = async (file: File | undefined) => {
    if (!file) return;
    try {
      const added = await importBackup(parseBackup(await file.text()));
      await loadAppState();
      setMessage({ tone: 'good', text: `Restored ${plural(added.games, 'game')} and ${plural(added.puzzles, 'puzzle')}.` });
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof BackupError ? error.message : 'We couldn’t read that file. Nothing was changed.' });
    }
  };
  const eraseAll = async () => {
    if (!confirm('Delete every game, analysis and puzzle saved in this browser? This can’t be undone.')) return;
    await destroyDb();
    location.hash = '#/';
    location.reload();
  };

  return (
    <div className="stack settings">
      <h1 className="display">Settings</h1>
      <div className="two">
        <div className="stack">
        <section className="card stack">
          <h2>Board and sound</h2>
          <Choice label="Board colours" value={current.boardTheme} options={THEMES} onChange={(boardTheme) => updateSettings({ boardTheme })} />
          <div className="settings-board"><Board fen="r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3" orientation="white" lastMove="f1c4" /></div>
          <label className="check"><input type="checkbox" checked={current.sound} onChange={(e) => { updateSettings({ sound: e.target.checked }); if (e.target.checked) playSound('right'); }} />Play sounds</label>
        </section>
        <section className="card stack-tight">
          <h2>Keyboard shortcuts</h2>
          <ShortcutList />
        </section>
        </div>
        <div className="stack">
          <section className="card stack">
            <h2>Analysis</h2>
            <Choice label="How closely to look" value={current.strength} options={STRENGTHS} onChange={(strength) => updateSettings({ strength })} />
            <p className="small muted">Standard suits most people. Deep takes about three times as long. Games you’ve already analysed keep their results. The <Term name="engine" /> runs on this device.</p>
          </section>
          <section className="card stack" aria-labelledby="data-title">
            <h2 id="data-title">Your data</h2>
            <p>Games, puzzles and progress are saved only in this browser. Clearing site data deletes them, so keep a backup if they matter to you.</p>
            <div className="row">
              <Button onClick={() => void save()}>Save a backup</Button>
              <label className="btn btn-quiet file-button">Restore a backup<input type="file" accept=".json,application/json" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ''; }} /></label>
            </div>
            {message && <Notice tone={message.tone}>{message.text}</Notice>}
            <div><Button look="quiet" small className="danger" onClick={() => void eraseAll()}>Delete everything</Button></div>
          </section>
        </div>
      </div>
      <section className="card stack-tight">
        <h2>About</h2>
        <p>Blunder Board is free and open source, under the GNU General Public License v3 or later. <a href="https://github.com/GauravBohra667/Blunder-Board">See the source code</a>. It isn’t connected with {SITE_NAMES.lichess} or {SITE_NAMES.chesscom}.</p>
        <ul className="credits">
          <li>Engine: <a href="https://github.com/nmrugg/stockfish.js">Stockfish.js 19</a>, based on <a href="https://stockfishchess.org">Stockfish</a> (GPL-3.0, <a href={`${import.meta.env.BASE_URL}engine/LICENSE.txt`}>licence</a>)</li>
          <li>Board: <a href="https://github.com/lichess-org/chessground">Chessground</a> (GPL-3.0 or later). Pieces: Colin M.L. Burnett (GPL-2.0 or later)</li>
          <li>Chess rules: <a href="https://github.com/jhlywa/chess.js">chess.js</a> (BSD-2-Clause). Opening names: <a href="https://github.com/lichess-org/chess-openings">lichess-org/chess-openings</a> (CC0)</li>
          <li>Demo games: <a href="https://database.lichess.org">Lichess open database</a> (CC0). Winning-chance formula: <a href="https://lichess.org/page/accuracy">Lichess</a></li>
          <li>Fonts: Pixelify Sans and Atkinson Hyperlegible (SIL Open Font License 1.1). Sounds are generated by the app.</li>
        </ul>
      </section>
    </div>
  );
}
