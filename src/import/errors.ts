export type ImportErrorCode = 'not-found' | 'rate-limited' | 'offline' | 'server' | 'empty' | 'bad-pgn' | 'cancelled';

/** An import problem with a message that is safe to show to the user. */
export class ImportError extends Error {
  constructor(
    readonly code: ImportErrorCode,
    message: string,
    /** Seconds to wait before trying again, when the site told us to slow down. */
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'ImportError';
  }
}
