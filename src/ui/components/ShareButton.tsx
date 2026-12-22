import { useEffect, useRef, useState } from 'react';
import type { Leak } from '../../analysis/leaks';
import type { Results } from '../../analysis/stats';
import { streak } from '../../analysis/progress';
import { getActivity } from '../../storage/db';
import { download } from '../download';
import { drawSummary } from '../summaryImage';
import { Button } from './basics';

interface Props {
  name: string;
  results: Results;
  leaks: Leak[];
  analysed: number;
}

/** Shows a preview of the summary picture, then saves it. Nothing is uploaded. */
export function ShareButton({ name, results, leaks, analysed }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState(false);
  const summary = `${name}: ${results.wins} won, ${results.draws} drawn, ${results.losses} lost. ${leaks.map((l) => l.title).join('. ')}`;

  useEffect(() => {
    if (!open) return;
    dialog.current?.showModal();
    void getActivity().then((days) => canvas.current && drawSummary(canvas.current, { name, results, leaks, analysed, streak: streak(days, Date.now()).days }));
  }, [open]);

  const save = () => canvas.current?.toBlob((blob) => blob && download(blob, 'blunder-board-summary.png'), 'image/png');
  return (
    <>
      <Button onClick={() => setOpen(true)}>Make a summary picture</Button>
      {open && (
        <dialog ref={dialog} className="dialog" aria-labelledby="share-title" onClose={() => setOpen(false)}>
          <h2 id="share-title">Your summary picture</h2>
          <canvas ref={canvas} role="img" aria-label={summary} />
          <div className="row">
            <Button look="primary" onClick={save}>Download</Button>
            <Button look="quiet" onClick={() => dialog.current?.close()}>Close</Button>
          </div>
          <p className="small muted">Made on your device. It includes your name as shown, so check you’re happy to share it.</p>
        </dialog>
      )}
    </>
  );
}
