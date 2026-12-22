import { useState } from 'react';
import { batch, BATCH_SIZE, pickForBatch, startBatch } from '../../engine/batch';
import { useStore } from '../../state/store';
import { plural } from '../format';
import { Button } from './basics';

export function BatchButton({ owner, waiting, look = 'secondary' }: { owner: string; waiting: number; look?: 'primary' | 'secondary' }) {
  const running = useStore(batch).status === 'running';
  const [starting, setStarting] = useState(false);
  if (!waiting) return null;
  const start = async () => {
    setStarting(true);
    const ids = await pickForBatch(owner);
    setStarting(false);
    void startBatch(ids);
  };
  return (
    <Button look={look} disabled={running || starting} onClick={() => void start()} title="Runs in the background while you do something else">
      {running ? 'Analysing…' : `Analyse my last ${plural(Math.min(BATCH_SIZE, waiting), 'game')}`.replace(' 1 game', ' game')}
    </Button>
  );
}
