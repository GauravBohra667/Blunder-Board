import { useEffect, useRef } from 'react';
import type { JudgedMove } from '../../analysis/judge';
import type { Label } from '../../types';

/** Traditional chess annotation marks, so labels never depend on colour alone. */
export const GLYPH: Record<Label, string> = { inaccuracy: '?!', mistake: '?', blunder: '??' };

interface MoveListProps {
  sans: string[];
  /** True when the game starts with Black to move. */
  blackFirst: boolean;
  marks: Map<number, JudgedMove>;
  ply: number;
  onSelect: (ply: number) => void;
}

export function MoveList({ sans, blackFirst, marks, ply, onSelect }: MoveListProps) {
  const list = useRef<HTMLOListElement>(null);

  // Keep the current move visible without scrolling the page itself.
  useEffect(() => {
    const box = list.current;
    const current = box?.querySelector<HTMLElement>('[aria-current]');
    if (!box) return;
    if (!current) box.scrollTop = 0;
    else if (current.offsetTop < box.scrollTop || current.offsetTop + current.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = current.offsetTop - box.clientHeight / 2;
    }
  }, [ply]);

  const offset = blackFirst ? 1 : 0;
  const rows = Math.ceil((sans.length + offset) / 2);
  const cell = (index: number) => {
    if (index < 0 || index >= sans.length) return <span className="move-gap">{index < 0 ? '…' : ''}</span>;
    const label = marks.get(index)?.label;
    return (
      <button
        type="button"
        className={`move ${label ? `move-${label}` : ''}`}
        aria-current={ply === index + 1 ? 'step' : undefined}
        aria-label={label ? `${sans[index]}, ${label}` : undefined}
        onClick={() => onSelect(index + 1)}
      >
        {sans[index]}{label && <b className="glyph">{GLYPH[label]}</b>}
      </button>
    );
  };

  return (
    <ol className="moves" ref={list} aria-label="Moves">
      {Array.from({ length: rows }, (_, row) => (
        <li key={row}>
          <span className="move-number num">{row + 1}.</span>
          {cell(row * 2 - offset)}
          {cell(row * 2 + 1 - offset)}
        </li>
      ))}
    </ol>
  );
}
