import { ImportError } from './errors';

export interface HttpOptions {
  signal?: AbortSignal;
  headers?: Record<string, string>;
  fetchFn?: typeof fetch;
}

/** Runs one request and turns network and rate-limit failures into friendly errors. */
export async function request(url: string, site: string, options: HttpOptions = {}): Promise<Response> {
  const { signal, headers, fetchFn = fetch } = options;
  let response: Response;
  try {
    response = await fetchFn(url, { signal, headers });
  } catch {
    if (signal?.aborted) throw new ImportError('cancelled', 'Import cancelled.');
    throw new ImportError('offline', `Couldn't reach ${site}. Check your connection and try again.`);
  }
  if (response.status === 429) {
    const wait = Number(response.headers.get('Retry-After')) || 60;
    throw new ImportError('rate-limited', `${site} asked us to slow down.`, wait);
  }
  if (response.status >= 500) {
    throw new ImportError('server', `${site} is having trouble right now. Try again in a few minutes.`);
  }
  return response;
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancelled = () => {
      clearTimeout(timer);
      reject(new ImportError('cancelled', 'Import cancelled.'));
    };
    if (signal?.aborted) return cancelled();
    timer = setTimeout(() => {
      signal?.removeEventListener('abort', cancelled);
      resolve();
    }, ms);
    signal?.addEventListener('abort', cancelled, { once: true });
  });
}
