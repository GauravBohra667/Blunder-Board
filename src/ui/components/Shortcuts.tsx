import { useEffect, useRef, useState } from 'react';
import { useKeys } from '../hooks';
import { Button } from './basics';

const SHORTCUTS: [keys: string[], action: string][] = [
  [['←', '→'], 'Previous or next move'],
  [['Home', 'End'], 'Start or end of the game'],
  [['N', 'P'], 'Next or previous blunder'],
  [['F'], 'Flip the board'],
  [['H'], 'Hint'],
  [['S'], 'Show the solution'],
  [['B', 'G'], 'After solving: better move, or game move'],
  [['Enter'], 'Next puzzle'],
  [['?'], 'Show this list'],
];

export function ShortcutList() {
  return (
    <dl className="shortcuts">
      {SHORTCUTS.map(([keys, action]) => (
        <div key={action}><dt>{keys.map((k) => <kbd key={k}>{k}</kbd>)}</dt><dd>{action}</dd></div>
      ))}
    </dl>
  );
}

/** Opens with "?" from anywhere. */
export function ShortcutDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useKeys((key) => {
    if (key === '?') return setOpen(true), true;
  });
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="shortcuts-title" onClose={() => setOpen(false)}>
      <h2 id="shortcuts-title">Keyboard shortcuts</h2>
      <ShortcutList />
      <div><Button look="primary" onClick={() => dialog.current?.close()}>Close</Button></div>
    </dialog>
  );
}
