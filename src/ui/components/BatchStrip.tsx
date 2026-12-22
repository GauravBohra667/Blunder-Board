import { batch, dismissBatch, startBatch, stopBatch } from '../../engine/batch';
import { useStore } from '../../state/store';
import { opponentOf, plural } from '../format';
import { Button, LinkButton, ProgressBar } from './basics';

/** Shows background analysis on every screen, so it's never a mystery why the fan is on. */
export function BatchStrip() {
  const state = useStore(batch);
  if (state.status === 'idle') return null;
  return (
    <aside className="batch" aria-label="Background analysis">
      <div className="batch-inner">
        {state.status === 'running' && (
          <>
            <span>Analysing game {state.done + 1} of {state.total}: against {opponentOf(state.current).name}. Keep this tab open.</span>
            <ProgressBar value={state.done} max={state.total} label="Games analysed" />
            <Button small look="quiet" onClick={stopBatch}>Stop</Button>
          </>
        )}
        {state.status === 'paused' && (
          <>
            <span>{plural(state.left.length, 'game')} left to analyse from last time.</span>
            <Button small onClick={() => void startBatch(state.left)}>Carry on</Button>
            <Button small look="quiet" onClick={() => void dismissBatch()}>Not now</Button>
          </>
        )}
        {state.status === 'finished' && (
          <>
            <span role="status">
              {state.done > 0 ? `${plural(state.done, 'game')} analysed.` : 'The analysis didn’t work.'}
              {state.failed > 0 && ` ${plural(state.failed, 'game')} couldn’t be finished.`}
            </span>
            <LinkButton small href="#/leaks" onClick={() => void dismissBatch()}>See your leaks</LinkButton>
            <LinkButton small href="#/puzzles" onClick={() => void dismissBatch()}>Get puzzles</LinkButton>
            <Button small look="quiet" onClick={() => void dismissBatch()}>Close</Button>
          </>
        )}
      </div>
    </aside>
  );
}
