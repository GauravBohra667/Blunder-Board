// Runs the same Stockfish build under Node, for tests and for preparing the demo.
import { spawn } from 'node:child_process';
import { Engine, type EnginePort } from './engine';

export function nodeEngine(): Engine {
  return new Engine((): EnginePort => {
    const child = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js']);
    const port: EnginePort = {
      send: (command) => void child.stdin.write(`${command}\n`),
      onLine: () => {},
      onFail: () => {},
      close: () => void child.kill(),
    };
    let buffer = '';
    child.stdout.on('data', (chunk) => {
      const lines = (buffer + chunk).split('\n');
      buffer = lines.pop()!;
      for (const line of lines) port.onLine(line.trim());
    });
    child.on('error', (error) => port.onFail(error.message));
    child.on('exit', () => port.onFail('The engine stopped.'));
    return port;
  });
}
