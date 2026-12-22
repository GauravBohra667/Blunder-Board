import { Engine, type EnginePort } from './engine';

function openWorker(): EnginePort {
  const url = new URL(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`, document.baseURI);
  const worker = new Worker(url);
  const port: EnginePort = {
    send: (command) => worker.postMessage(command),
    onLine: () => {},
    onFail: () => {},
    close: () => worker.terminate(),
  };
  worker.onmessage = (event) => {
    for (const line of String(event.data).split('\n')) port.onLine(line.trim());
  };
  worker.onerror = (event) => {
    event.preventDefault();
    port.onFail('The chess engine couldn’t start in this browser.');
  };
  return port;
}

/** One engine for the whole app. It loads the first time something needs analysing. */
export const engine = new Engine(openWorker);
