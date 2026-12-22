import { useMemo } from 'react';
import { lineToSan } from '../../analysis/replay';

export interface Preview {
  /** Which line is on the board. */
  id: string;
  fen: string;
  line: string[];
  /** How many moves of the line have been played. */
  step: number;
}

/** An engine line as clickable moves. Clicking one shows that position on the board. */
export function EngineLine({ id, fen, line, preview, onPreview, max = 6 }: {
  id: string;
  fen: string;
  line: string[];
  preview: Preview | null;
  onPreview: (preview: Preview) => void;
  max?: number;
}) {
  const sans = useMemo(() => lineToSan(fen, line.slice(0, max)), [fen, line, max]);
  const fields = fen.split(' ');
  const start = (Number(fields[5]) - 1) * 2 + (fields[1] === 'b' ? 1 : 0);
  return (
    <span className="line">
      {sans.map((san, i) => {
        const ply = start + i;
        const number = ply % 2 === 0 ? `${ply / 2 + 1}. ` : i === 0 ? `${(ply + 1) / 2}… ` : '';
        const current = preview?.id === id && preview.step === i + 1;
        return (
          <button key={i} type="button" className="line-move num" aria-current={current ? 'step' : undefined} onClick={() => onPreview({ id, fen, line, step: i + 1 })}>
            {number}{san}
          </button>
        );
      })}
    </span>
  );
}
