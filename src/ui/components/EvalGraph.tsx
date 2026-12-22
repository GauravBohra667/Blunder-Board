import { useId, useRef, useState, type PointerEvent } from 'react';
import type { JudgedMove } from '../../analysis/judge';
import { winChance } from '../../analysis/winprob';
import type { Color, PositionEval } from '../../types';
import { moveNumber } from '../format';

interface EvalGraphProps {
  evals: PositionEval[];
  /** Number of positions in the game, so the graph fills from the left during analysis. */
  total: number;
  side: Color;
  sans: string[];
  marks: JudgedMove[];
  ply: number;
  onSelect: (ply: number) => void;
}

const W = 600;
const H = 120;

/** The player's winning chance through the game. Up is good for the player, whichever colour they had. */
export function EvalGraph({ evals, total, side, sans, marks, ply, onSelect }: EvalGraphProps) {
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const clip = useId();
  const x = (index: number) => (total > 1 ? (index / (total - 1)) * W : 0);
  const chances = evals.map((e) => winChance(e, side));
  const y = (chance: number) => H - (chance / 100) * H;
  const line = chances.map((c, i) => `${x(i).toFixed(1)},${y(c).toFixed(1)}`).join(' ');
  const last = x(Math.max(0, chances.length - 1));

  const indexAt = (event: PointerEvent) => {
    const box = svg.current!.getBoundingClientRect();
    const index = Math.round(((event.clientX - box.left) / box.width) * (total - 1));
    return Math.max(0, Math.min(evals.length - 1, index));
  };
  const shown = hover ?? null;
  const blunders = marks.filter((m) => m.label === 'blunder');

  return (
    <figure className="graph">
      <figcaption className="graph-title">Your winning chance</figcaption>
      <div className="graph-plot">
        <svg
          ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
          aria-label={`Graph of your winning chance over ${sans.length} moves, with ${blunders.length} blunders marked. Use the move list for exact moves.`}
          onPointerMove={(e) => evals.length && setHover(indexAt(e))}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => evals.length && onSelect(indexAt(e as unknown as PointerEvent))}
        >
          <defs>
            <clipPath id={`${clip}-up`}><rect width={W} height={H / 2} /></clipPath>
            <clipPath id={`${clip}-down`}><rect y={H / 2} width={W} height={H / 2} /></clipPath>
          </defs>
          {chances.length > 1 && (
            <>
              <polygon className="graph-up" clipPath={`url(#${clip}-up)`} points={`0,${H / 2} ${line} ${last},${H / 2}`} />
              <polygon className="graph-down" clipPath={`url(#${clip}-down)`} points={`0,${H / 2} ${line} ${last},${H / 2}`} />
              <polyline className="graph-line" points={line} />
            </>
          )}
          <line className="graph-mid" x1="0" x2={W} y1={H / 2} y2={H / 2} />
          <line className="graph-now" x1={x(ply)} x2={x(ply)} y1="0" y2={H} />
          {shown !== null && <line className="graph-hover" x1={x(shown)} x2={x(shown)} y1="0" y2={H} />}
        </svg>
        {/* Markers are HTML so the stretched drawing doesn't distort them. */}
        {blunders.map((m) => m.index + 1 < chances.length && (
          <span key={m.index} className="graph-mark" style={{ left: `${(x(m.index + 1) / W) * 100}%`, top: `${100 - chances[m.index + 1]}%` }} aria-hidden="true">??</span>
        ))}
        {shown !== null && (
          <span className="graph-tip num" style={{ left: `clamp(4.5rem, ${(x(shown) / W) * 100}%, calc(100% - 4.5rem))` }}>
            {shown === 0 ? 'Start' : `${moveNumber(shown)} ${sans[shown - 1]}`} · {Math.round(chances[shown])}%
          </span>
        )}
      </div>
    </figure>
  );
}
