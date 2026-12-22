import type { Leak } from '../analysis/leaks';
import type { Results } from '../analysis/stats';

export interface SummaryData {
  name: string;
  results: Results;
  leaks: Leak[];
  analysed: number;
  streak: number;
}

const WIDTH = 1200;
const HEIGHT = 630;
const C = { green: '#14291f', cream: '#f6eed9', ink: '#241a11', soft: '#5c4b39', walnut: '#5a3a24', light: '#eadfc3', gold: '#e3b34c' };

/** Draws a 1200x630 picture, the usual size for link and social previews. */
export async function drawSummary(canvas: HTMLCanvasElement, data: SummaryData): Promise<void> {
  const display = '"Pixelify Sans"';
  const body = '"Atkinson Hyperlegible"';
  await Promise.all([document.fonts.load(`600 40px ${display}`), document.fonts.load(`400 24px ${body}`), document.fonts.load(`700 24px ${body}`)]).catch(() => {});
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const fill = (color: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  const text = (value: string, x: number, y: number, font: string, color: string, max = WIDTH) => {
    ctx.font = font;
    ctx.fillStyle = color;
    let shown = value;
    while (ctx.measureText(shown).width > max && shown.length > 2) shown = `${shown.slice(0, -2).trimEnd()}…`;
    ctx.fillText(shown, x, y);
  };

  fill(C.green, 0, 0, WIDTH, HEIGHT);
  for (let x = 0; x < WIDTH; x += 30) {
    fill((x / 30) % 2 ? C.walnut : C.light, x, 0, 30, 30);
    fill((x / 30) % 2 ? C.light : C.walnut, x, HEIGHT - 30, 30, 30);
  }

  text(data.name, 60, 112, `600 58px ${display}`, C.cream, 760);
  text('Blunder Board', 1140 - 262, 106, `600 38px ${display}`, C.gold);
  const { wins, draws, losses, games, score } = data.results;
  const tiles: [string, string][] = [[String(games.length), 'games'], [`${wins}–${draws}–${losses}`, 'won–drawn–lost'], [`${Math.round(score * 100)}%`, 'score']];
  if (data.streak > 1) tiles.push([String(data.streak), 'day puzzle streak']);
  const width = (WIDTH - 120 - (tiles.length - 1) * 20) / tiles.length;
  tiles.forEach(([value, label], i) => {
    const x = 60 + i * (width + 20);
    fill(C.cream, x, 150, width, 130);
    text(value, x + 22, 215, `600 50px ${display}`, C.ink, width - 40);
    text(label, x + 22, 254, `400 24px ${body}`, C.soft, width - 40);
  });

  fill(C.cream, 60, 300, WIDTH - 120, 270);
  text(data.leaks.length ? 'Biggest leaks' : 'No clear leaks found yet', 86, 348, `600 34px ${display}`, C.ink);
  if (!data.leaks.length) text(`Based on ${games.length} games, ${data.analysed} of them analysed.`, 86, 400, `400 26px ${body}`, C.soft);
  data.leaks.forEach((leak, i) => {
    const y = 398 + i * 64;
    fill(i % 2 ? C.walnut : C.green, 86, y - 28, 42, 42);
    text(String(i + 1), 100, y + 4, `600 30px ${display}`, C.cream);
    text(leak.title, 146, y - 6, `700 26px ${body}`, C.ink, 950);
    text(`${leak.strength === 'early' ? 'Early sign: ' : ''}${leak.sample}`, 146, y + 20, `400 20px ${body}`, C.soft, 950);
  });
}
