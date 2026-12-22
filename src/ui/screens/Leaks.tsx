import { useState, type ReactNode } from 'react';
import { MAX_LEAKS, NEEDED, type Leak } from '../../analysis/leaks';
import { per100, type AnalysedStats, type ImportStats, type OpeningResults, type Rate, type Results } from '../../analysis/stats';
import { activeOwner, libraries } from '../../state/app';
import { pickPuzzles } from '../../state/practice';
import { link } from '../../state/router';
import { useStore } from '../../state/store';
import type { Puzzle, TimeClass } from '../../types';
import { Button, EmptyState, LinkButton, Loading, Notice, Term } from '../components/basics';
import { BatchButton } from '../components/BatchButton';
import { ShareButton } from '../components/ShareButton';
import { COLOUR, plural, TIME_CLASS } from '../format';
import { useData, useTitle } from '../hooks';
import { loadLeaks } from '../leakData';

export function Leaks() {
  useTitle('Leaks');
  const owner = useStore(activeOwner);
  const name = useStore(libraries).find((l) => l.id === owner)?.name ?? '';
  const data = useData(async () => (owner ? loadLeaks(owner) : null), [owner]);

  if (data.status === 'loading') return <Loading label="Going through your games" />;
  if (data.status === 'error') throw data.error;
  if (!data.value?.games.length || !owner) {
    return (
      <EmptyState title="No games to search" action={<LinkButton look="primary" href="#/">Import games</LinkButton>}>
        Import some games and we’ll look for the habits that cost you points.
      </EmptyState>
    );
  }
  const { games, analyses, puzzles, imported, analysed, report } = data.value;
  const top = report.leaks.slice(0, MAX_LEAKS);
  const waiting = games.length - analyses.size;

  return (
    <div className="stack leaks">
      <div className="page-head">
        <div>
          <h1 className="display">Leak finder</h1>
          <p className="muted">{name} · {plural(games.length, 'game')}, {analyses.size} analysed</p>
        </div>
        <div className="row">
          <BatchButton owner={owner} waiting={waiting} look={analyses.size < NEEDED.analysedGames ? 'primary' : 'secondary'} />
          <Button look="quiet" onClick={() => document.getElementById('leaks-title')?.scrollIntoView()}>
            {top.length ? `Skip to your ${top.length === 1 ? 'leak' : `${top.length} leaks`}` : 'Skip to your leaks'}
          </Button>
        </div>
      </div>

      <Record results={imported.all} />
      <div className="two">
        <ResultsTable title="By colour" rows={(['white', 'black'] as const).flatMap((c) => { const r = imported.byColor.get(c); return r ? [{ label: COLOUR[c], ...r }] : []; })} needed={NEEDED.colorGames} />
        <ResultsTable title={<>By <Term name="time control" /></>} rows={(Object.keys(TIME_CLASS) as TimeClass[]).flatMap((t) => { const r = imported.byTime.get(t); return r ? [{ label: TIME_CLASS[t], ...r }] : []; })} needed={NEEDED.timeControlGames} />
      </div>
      <Openings openings={imported.openings} />

      <h2 className="section-title">Where your blunders happen</h2>
      {analysed.games.length === 0
        ? <Notice title="No analysed games yet">Your results above need no engine. To see where you blunder, analyse a few games first.</Notice>
        : <Blunders stats={analysed} imported={imported} />}

      <section className="stack leaks-top" aria-labelledby="leaks-title">
        <h2 id="leaks-title" className="display leaks-heading">
          {top.length === MAX_LEAKS ? 'Your 3 biggest leaks' : top.length ? `Your ${top.length === 1 ? 'biggest leak' : `${top.length} biggest leaks`} so far` : 'No leaks to report yet'}
        </h2>
        {top.map((leak, i) => <LeakCard key={leak.id} leak={leak} rank={i + 1} puzzles={puzzles} />)}
        {top.length < MAX_LEAKS && (
          <Notice title={top.length ? 'That’s all the evidence supports' : 'Nothing stands out'}>
            {report.gaps.length > 0
              ? <>We’d rather say nothing than guess. Here’s what we can’t judge yet:<ul className="gaps">{report.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul></>
              : 'We had enough games to compare, and no other habit clearly costs you points.'}
          </Notice>
        )}
        {top.length === MAX_LEAKS && report.gaps.length > 0 && (
          <details className="more"><summary>What we can’t judge yet</summary><ul className="gaps">{report.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul></details>
        )}
        <div className="row"><ShareButton name={name} results={imported.all} leaks={top} analysed={analysed.games.length} /></div>
      </section>
    </div>
  );
}

function LeakCard({ leak, rank, puzzles }: { leak: Leak; rank: number; puzzles: Puzzle[] }) {
  const matching = leak.puzzles ? pickPuzzles(puzzles, leak.puzzles).length : 0;
  return (
    <article className="card leak">
      <span className="leak-rank display" aria-hidden="true">{rank}</span>
      <div className="stack-tight">
        <h3 className="leak-title">{leak.title}</h3>
        <p>{leak.evidence}</p>
        <p className="small"><span className={`strength strength-${leak.strength}`}>{leak.strength === 'clear' ? 'Clear pattern' : 'Early sign'}</span> <span className="muted">Based on {leak.sample}.{leak.strength === 'early' && ' This could still be chance.'}</span></p>
        <p><strong>Try this:</strong> {leak.advice}</p>
        <div className="row">
          {matching > 0 && <LinkButton look="primary" small href={link(['solve'], leak.puzzles as Record<string, string>)}>Solve {plural(matching, 'puzzle')}</LinkButton>}
          <LinkButton look={matching ? 'quiet' : 'primary'} small href={link(['games'], { leak: leak.id })}>See {plural(leak.games.length, 'game')}</LinkButton>
        </div>
      </div>
    </article>
  );
}

function Record({ results }: { results: Results }) {
  return (
    <dl className="tiles">
      <div className="tile"><dt>Won</dt><dd className="display num">{results.wins}</dd></div>
      <div className="tile"><dt>Drawn</dt><dd className="display num">{results.draws}</dd></div>
      <div className="tile"><dt>Lost</dt><dd className="display num">{results.losses}</dd></div>
      <div className="tile"><dt><Term name="score">Score</Term></dt><dd className="display num">{Math.round(results.score * 100)}%</dd></div>
    </dl>
  );
}

type Row = Results & { label: string };

function ResultsTable({ title, rows, needed }: { title: ReactNode; rows: Row[]; needed: number }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      <table className="results">
        <thead><tr><th scope="col"><span className="sr-only">Group</span></th><th scope="col">Games</th><th scope="col">Score</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              <td className="num">{row.games.length}</td>
              <td><ScoreBar results={row} few={row.games.length < needed} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function ScoreBar({ results, few }: { results: Results; few: boolean }) {
  if (!results.games.length) return <span className="muted small">No finished games</span>;
  return (
    <span className="score" title={`${results.wins} won, ${results.draws} drawn, ${results.losses} lost`}>
      <span className="num score-number">{Math.round(results.score * 100)}%</span>
      <span className="score-track" aria-hidden="true"><span style={{ width: `${results.score * 100}%` }} /></span>
      {few && <span className="small muted few">Few games</span>}
    </span>
  );
}

function Openings({ openings }: { openings: OpeningResults[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? openings : openings.slice(0, 6);
  return (
    <section className="card">
      <h2>By opening</h2>
      <table className="results results-openings">
        <thead><tr><th scope="col">Opening</th><th scope="col">Games</th><th scope="col">Score</th></tr></thead>
        <tbody>
          {shown.map((o) => (
            <tr key={o.color + o.name}>
              <th scope="row"><span className={`colour colour-${o.color}`}><span><span className="sr-only">As {COLOUR[o.color]}: </span>{o.name}</span></span></th>
              <td className="num">{o.games.length}</td>
              <td><ScoreBar results={o} few={o.games.length < NEEDED.openingGames} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {openings.length > 6 && <Button look="quiet" small onClick={() => setAll(!all)} aria-expanded={all}>{all ? 'Show fewer' : `Show all ${openings.length}`}</Button>}
      <p className="small muted">The dot shows which colour you had. Fewer than {NEEDED.openingGames} games is too few to judge.</p>
    </section>
  );
}

function Blunders({ stats, imported }: { stats: AnalysedStats; imported: ImportStats }) {
  const { phases, hurried, unhurried, winning, slipped } = stats;
  const hasClocks = hurried.moves + unhurried.moves > 0;
  return (
    <>
      <div className="two">
        <section className="card">
          <h2>By part of the game</h2>
          <RateBars rows={[
            ['Opening', phases.opening],
            [<Term key="m" name="middlegame">Middlegame</Term>, phases.middlegame],
            [<Term key="e" name="endgame">Endgame</Term>, phases.endgame],
          ]} />
        </section>
        <section className="card">
          <h2>In <Term name="time trouble" /></h2>
          {hasClocks
            ? <RateBars rows={[['Short of time', hurried], ['With time left', unhurried]]} />
            : <p>These games have no clock data, so we can’t tell.</p>}
          {imported.all.losses > 0 && <p className="small muted">{imported.lostOnTime.length} of your {plural(imported.all.losses, 'loss', 'losses')} came from running out of time.</p>}
        </section>
      </div>
      <section className="card stack-tight">
        <h2>Winning positions</h2>
        {winning.length === 0
          ? <p>You haven’t had a clearly winning position in the games analysed so far.</p>
          : (
            <>
              <p>You were clearly winning in <strong>{plural(winning.length, 'game')}</strong> and won <strong>{winning.length - slipped.length}</strong> of them.{winning.length < NEEDED.winningGames && ' That’s too few to draw conclusions from.'}</p>
              {slipped.length > 0 && <div><LinkButton look="quiet" small href={link(['games'], { leak: 'slipped-wins' })}>See the {slipped.length === 1 ? 'one' : slipped.length} that got away</LinkButton></div>}
            </>
          )}
      </section>
    </>
  );
}

/** Blunders per 100 moves, all on one scale so the bars can be compared. */
function RateBars({ rows }: { rows: [ReactNode, Rate][] }) {
  const max = Math.max(1, ...rows.map(([, r]) => per100(r)));
  return (
    <table className="results">
      <thead><tr><th scope="col"><span className="sr-only">When</span></th><th scope="col">Blunders per 100 moves</th></tr></thead>
      <tbody>
        {rows.map(([label, rate], i) => (
          <tr key={i}>
            <th scope="row">{label}</th>
            <td>
              {rate.moves === 0 ? <span className="muted small">No moves yet</span> : (
                <span className="rate" title={`${rate.blunders} blunders in ${rate.moves} moves`}>
                  <span className="num score-number">{per100(rate).toFixed(1)}</span>
                  <span className="score-track rate-track" aria-hidden="true"><span style={{ width: `${(per100(rate) / max) * 100}%` }} /></span>
                  <span className="small muted num">{rate.blunders} in {rate.moves}{rate.moves < NEEDED.rateMoves && ' · few moves'}</span>
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
