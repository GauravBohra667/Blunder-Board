import { useState } from 'react';
import type { GameTrend } from '../../analysis/progress';
import type { ActivityDay } from '../../storage/db';
import { link } from '../../state/router';
import { formatDate, opponentOf, plural } from '../format';

const shortDay = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const dayLabel = (day: string) => shortDay.format(new Date(`${day}T12:00`));

/** Puzzles tried each day: solved ones solid, missed ones striped on top. */
export function ActivityChart({ days }: { days: ActivityDay[] }) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(4, ...days.map((d) => d.solved + d.missed));
  const describe = (d: ActivityDay) => `${dayLabel(d.day)}: ${d.solved} solved, ${d.missed} missed`;
  return (
    <figure className="bars">
      <figcaption>
        <strong>Puzzles each day</strong>
        <span className="legend"><i className="key key-solved" />Solved <i className="key key-missed" />Missed</span>
      </figcaption>
      <p className="bars-readout small num" aria-hidden="true">{at === null ? 'The last two weeks' : describe(days[at])}</p>
      <ol className="bars-plot" onMouseLeave={() => setAt(null)}>
        {days.map((d, i) => (
          <li key={d.day} onMouseEnter={() => setAt(i)} onClick={() => setAt(i)}>
            <span className="sr-only">{describe(d)}</span>
            {d.missed > 0 && <span className="bar bar-missed" style={{ height: `${(d.missed / max) * 100}%` }} />}
            {d.solved > 0 && <span className="bar bar-solved" style={{ height: `${(d.solved / max) * 100}%` }} />}
          </li>
        ))}
      </ol>
      <div className="bars-axis small muted" aria-hidden="true"><span>{dayLabel(days[0].day)}</span><span>Today</span></div>
    </figure>
  );
}

/** Blunders in each analysed game, oldest to newest. Bars link to the game. */
export function TrendChart({ trend }: { trend: GameTrend[] }) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(4, ...trend.map((t) => t.blunders));
  const describe = (t: GameTrend) => `${formatDate(t.game.playedAt)}, against ${opponentOf(t.game).name}: ${plural(t.blunders, 'blunder')}`;
  return (
    <figure className="bars">
      <figcaption><strong>Blunders per game</strong></figcaption>
      <p className="bars-readout small num" aria-hidden="true">{at === null ? `Your last ${trend.length} analysed games` : describe(trend[at])}</p>
      <ol className="bars-plot" onMouseLeave={() => setAt(null)}>
        {trend.map((t, i) => (
          <li key={t.game.id} onMouseEnter={() => setAt(i)}>
            <a href={link(['review', t.game.id])} aria-label={describe(t)} onFocus={() => setAt(i)}>
              <span className={`bar bar-trend ${t.blunders ? '' : 'bar-zero'}`} style={{ height: `${(t.blunders / max) * 100}%` }} />
            </a>
          </li>
        ))}
      </ol>
      <div className="bars-axis small muted" aria-hidden="true"><span>Oldest</span><span>Newest</span></div>
    </figure>
  );
}
