import { useId, useState, type ComponentProps, type ReactNode } from 'react';

type ButtonLook = { look?: 'primary' | 'secondary' | 'quiet'; small?: boolean };
const buttonClass = (look: string, small?: boolean, extra = '') => `btn btn-${look}${small ? ' btn-small' : ''} ${extra}`.trim();

export function Button({ look = 'secondary', small, className, ...props }: ComponentProps<'button'> & ButtonLook) {
  return <button type="button" className={buttonClass(look, small, className)} {...props} />;
}

export function LinkButton({ look = 'secondary', small, className, ...props }: ComponentProps<'a'> & ButtonLook) {
  return <a className={buttonClass(look, small, className)} {...props} />;
}

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'error' | 'good'; title?: string; children?: ReactNode }) {
  const icon = { info: 'i', error: '!', good: '✓' }[tone];
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span className="notice-icon" aria-hidden="true">{icon}</span>
      <div>
        {title && <strong>{title}</strong>}
        {children && <div>{children}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="card empty">
      <div className="empty-board" aria-hidden="true" />
      <h1 className="display">{title}</h1>
      <p>{children}</p>
      {action && <div className="row center">{action}</div>}
    </section>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <div className="loading" role="status">
      <span className="loading-squares" aria-hidden="true"><i /><i /><i /><i /></span>
      {label}
    </div>
  );
}

export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const percent = max ? Math.round((value / max) * 100) : 0;
  return (
    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={label}>
      <div className="progress-fill" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** Radio buttons styled as a segmented control. */
export function Choice<T extends string>({ label, value, options, onChange, hideLabel }: {
  label: string;
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (value: T) => void;
  hideLabel?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className={hideLabel ? 'sr-only' : 'field-label'}>{label}</legend>
      <div className="choice-options">
        {options.map((option) => (
          <label key={option.value} className="choice-option">
            <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const GLOSSARY = {
  blunder: 'A move that costs you at least 15 percentage points of winning chance.',
  mistake: 'A move that costs you 10 to 15 percentage points of winning chance.',
  inaccuracy: 'A small slip that costs you 5 to 10 percentage points of winning chance.',
  'winning chance': 'How often a player would be expected to win from here, worked out from the engine’s score. 50% is even.',
  engine: 'Stockfish, a very strong chess program. It runs on your own device.',
  'time control': 'How much time each player gets. 5+3 means 5 minutes each, plus 3 seconds per move.',
  PGN: 'The standard text format for chess games. Most chess sites and apps can export it.',
  'time trouble': 'Having less than a tenth of your starting time left (or under 10 seconds).',
  middlegame: 'The part after the first 10 moves, while plenty of pieces are still on the board.',
  endgame: 'The last part, when six or fewer pieces are left besides kings and pawns.',
  evaluation: 'The engine’s score. +1.0 means White is ahead by about one pawn; minus numbers favour Black.',
  score: 'Points per game: a win is 1, a draw is ½, a loss is 0. 50% is even.',
} as const;

/** A chess term with a short explanation on hover, focus or tap. */
export function Term({ name, children }: { name: keyof typeof GLOSSARY; children?: ReactNode }) {
  const id = useId();
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const show = (element: HTMLElement) => {
    const box = element.getBoundingClientRect();
    const half = 130;
    const middle = box.left + box.width / 2;
    setAt({ left: Math.max(half + 8, Math.min(document.documentElement.clientWidth - half - 8, middle)), top: box.bottom + 8 });
  };
  const hide = () => setAt(null);
  return (
    <>
      <button
        type="button"
        className="term"
        aria-describedby={at ? id : undefined}
        onMouseEnter={(e) => show(e.currentTarget)}
        onMouseLeave={hide}
        onFocus={(e) => show(e.currentTarget)}
        onBlur={hide}
        onClick={(e) => show(e.currentTarget)}
        onKeyDown={(e) => e.key === 'Escape' && hide()}
      >
        {children ?? name}
      </button>
      {at && <span role="tooltip" id={id} className="tooltip" style={at}>{GLOSSARY[name]}</span>}
    </>
  );
}
