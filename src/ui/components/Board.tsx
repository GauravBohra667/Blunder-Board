import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { Chess } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Color } from '../../types';
import { settings } from '../../state/app';
import { useStore } from '../../state/store';

export interface Arrow {
  uci: string;
  kind: 'best' | 'played' | 'reply';
}

interface BoardProps {
  fen: string;
  orientation: Color;
  lastMove?: string;
  arrows?: Arrow[];
  /** Squares to ring, used for hints. */
  rings?: string[];
  /** Called with a UCI move. The board is view-only without it. */
  onMove?: (uci: string) => void;
  /** Change this to put the pieces back after a rejected move. */
  resetKey?: unknown;
}

const BRUSH = { best: 'green', played: 'red', reply: 'blue' } as const;
const PROMOTIONS = [['q', 'queen'], ['r', 'rook'], ['b', 'bishop'], ['n', 'knight']] as const;
const NAMES: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

const squares = (uci: string): [Key, Key] => [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key];
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A plain-text description of the position for screen readers. */
export function describePosition(fen: string): string {
  const pieces: Record<'w' | 'b', string[]> = { w: [], b: [] };
  for (const row of new Chess(fen, { skipValidation: true }).board()) {
    for (const cell of row) if (cell) pieces[cell.color].push(`${NAMES[cell.type]} ${cell.square}`);
  }
  return `Chess board, ${fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move. White: ${pieces.w.join(', ')}. Black: ${pieces.b.join(', ')}.`;
}

export function Board({ fen, orientation, lastMove, arrows = [], rings = [], onMove, resetKey }: BoardProps) {
  const element = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [promoting, setPromoting] = useState<string | null>(null);
  const { boardTheme } = useStore(settings);
  const latest = useRef(onMove);
  latest.current = onMove;

  const position = useMemo(() => {
    const chess = new Chess(fen, { skipValidation: true });
    const dests = new Map<Key, Key[]>();
    const promotions = new Set<string>();
    for (const move of chess.moves({ verbose: true })) {
      dests.set(move.from, [...(dests.get(move.from) ?? []), move.to]);
      if (move.promotion) promotions.add(move.from + move.to);
    }
    const turn: Color = chess.turn() === 'w' ? 'white' : 'black';
    return { dests, promotions, turn, check: chess.inCheck() };
  }, [fen]);

  useEffect(() => {
    api.current = Chessground(element.current!, { fen, orientation, coordinates: true });
    return () => api.current?.destroy();
  }, []);

  useEffect(() => {
    setPromoting(null);
    api.current?.set({
      fen,
      orientation,
      turnColor: position.turn,
      check: position.check,
      lastMove: lastMove ? squares(lastMove) : [],
      viewOnly: !onMove,
      animation: { enabled: !reducedMotion(), duration: 180 },
      highlight: { lastMove: true, check: true },
      premovable: { enabled: false },
      drawable: { enabled: false, visible: true },
      movable: {
        free: false,
        color: onMove ? position.turn : undefined,
        dests: onMove ? position.dests : new Map(),
        showDests: true,
        events: {
          after(from, to) {
            if (position.promotions.has(from + to)) setPromoting(from + to);
            else latest.current?.(from + to);
          },
        },
      },
    });
  }, [fen, orientation, lastMove, Boolean(onMove), resetKey, position]);

  const shapeKey = JSON.stringify([arrows, rings]);
  useEffect(() => {
    const shapes: DrawShape[] = [
      ...arrows.map(({ uci, kind }) => ({ orig: squares(uci)[0], dest: squares(uci)[1], brush: BRUSH[kind] })),
      ...rings.map((square) => ({ orig: square as Key, brush: 'yellow' })),
    ];
    api.current?.setAutoShapes(shapes);
  }, [shapeKey, fen, resetKey]);

  const cancelPromotion = () => {
    setPromoting(null);
    api.current?.set({ fen, turnColor: position.turn, lastMove: lastMove ? squares(lastMove) : [], movable: { dests: position.dests } });
  };

  return (
    <div className="board-frame">
      <div className={`board board-${boardTheme}`} role="img" aria-label={describePosition(fen)}>
        <div ref={element} className="cg-host" />
      </div>
      {promoting && (
        <div className="promotion" role="dialog" aria-label="Choose a piece for your pawn" onKeyDown={(e) => e.key === 'Escape' && cancelPromotion()}>
          <p>Promote to</p>
          <div className="row center">
            {PROMOTIONS.map(([letter, name], i) => (
              <button key={letter} type="button" className="promotion-piece cg-wrap" autoFocus={i === 0} aria-label={name} onClick={() => onMove?.(promoting + letter)}>
                <piece className={`${name} ${position.turn}`} />
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-quiet btn-small" onClick={cancelPromotion}>Cancel</button>
        </div>
      )}
    </div>
  );
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      // Chessground draws pieces with a custom <piece> element; the promotion picker reuses its styles.
      piece: React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}
