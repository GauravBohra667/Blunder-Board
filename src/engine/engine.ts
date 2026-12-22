import type { PositionEval } from '../types';
import { parseInfo } from './uci';

/** The channel to a running engine: a Web Worker in the browser, a process in tests. */
export interface EnginePort {
  send(command: string): void;
  onLine: (line: string) => void;
  onFail: (reason: string) => void;
  close(): void;
}

export interface SearchOptions {
  nodes: number;
  /** How many good moves to report. */
  multipv?: number;
  /** Higher goes first. Lets a puzzle answer jump ahead of background analysis. */
  priority?: number;
  signal?: AbortSignal;
}

export class EngineError extends Error {
  name = 'EngineError';
}

interface Job extends Required<Omit<SearchOptions, 'signal'>> {
  fen: string;
  signal?: AbortSignal;
  results: PositionEval[];
  resolve: (evals: PositionEval[]) => void;
  reject: (reason: unknown) => void;
}

const START_TIMEOUT = 60_000;

/** Runs searches one at a time. Results come back best move first, scored for White. */
export class Engine {
  private port: EnginePort | null = null;
  private ready = false;
  private queue: Job[] = [];
  private job: Job | null = null;
  private startTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly openPort: () => EnginePort) {}

  search(fen: string, options: SearchOptions): Promise<PositionEval[]> {
    const { signal } = options;
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const job: Job = { fen, nodes: options.nodes, multipv: options.multipv ?? 1, priority: options.priority ?? 0, signal, results: [], resolve, reject };
      signal?.addEventListener('abort', () => this.abort(job), { once: true });
      const at = this.queue.findIndex((other) => other.priority < job.priority);
      this.queue.splice(at < 0 ? this.queue.length : at, 0, job);
      this.next();
    });
  }

  close(): void {
    clearTimeout(this.startTimer);
    this.port?.close();
    this.port = null;
    this.ready = false;
  }

  private start(): void {
    const port = this.openPort();
    this.port = port;
    port.onLine = (line) => this.port === port && this.read(line);
    port.onFail = (reason) => this.port === port && this.fail(reason);
    this.startTimer = setTimeout(() => this.fail('The engine took too long to start.'), START_TIMEOUT);
    port.send('uci');
  }

  private next(): void {
    if (this.job || !this.queue.length) return;
    if (!this.port) this.start();
    if (!this.ready) return;
    const job = this.queue.shift()!;
    this.job = job;
    this.port!.send(`setoption name MultiPV value ${job.multipv}`);
    this.port!.send(`position fen ${job.fen}`);
    this.port!.send(`go nodes ${job.nodes}`);
  }

  private read(line: string): void {
    if (line === 'uciok') {
      clearTimeout(this.startTimer);
      this.ready = true;
      return this.next();
    }
    const job = this.job;
    if (!job) return;
    if (line.startsWith('bestmove')) {
      this.job = null;
      if (job.signal?.aborted) job.reject(job.signal.reason);
      else if (job.results.length) job.resolve(job.results.filter(Boolean));
      else job.reject(new EngineError('The engine had no answer for this position.'));
      return this.next();
    }
    const info = parseInfo(line, job.fen.split(' ')[1] === 'b');
    if (info) job.results[info.multipv - 1] = info.eval;
  }

  private abort(job: Job): void {
    const waiting = this.queue.indexOf(job);
    if (waiting >= 0) {
      this.queue.splice(waiting, 1);
      job.reject(job.signal!.reason);
    } else if (this.job === job) {
      this.port?.send('stop'); // The engine answers with "bestmove", which rejects the job.
    }
  }

  /** The engine crashed or never loaded. Everything waiting fails; the next search starts afresh. */
  private fail(reason: string): void {
    this.close();
    const failed = [this.job, ...this.queue].filter((j) => j !== null);
    this.job = null;
    this.queue = [];
    for (const job of failed) job.reject(new EngineError(reason));
  }
}
