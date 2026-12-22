// Fails when something that ships with the app has a licence that can't go into a GPL-3.0 project.
import { readFileSync } from 'node:fs';

const COMPATIBLE = new Set([
  'MIT', 'ISC', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'CC0-1.0', 'Unlicense',
  'OFL-1.1', // fonts, bundled alongside the program
  'GPL-3.0', 'GPL-3.0-only', 'GPL-3.0-or-later', 'LGPL-3.0-or-later', 'MPL-2.0',
]);

const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const shipped = Object.entries(packages).filter(([path, info]) => path && !info.dev && !info.devOptional);
const rows = shipped.map(([path, info]) => {
  const license = info.license ?? JSON.parse(readFileSync(`${path}/package.json`, 'utf8')).license ?? 'UNKNOWN';
  return { name: path.replace(/^.*node_modules\//, ''), version: info.version, license, ok: COMPATIBLE.has(license) };
});
for (const { name, version, license, ok } of rows) console.log(`${ok ? 'ok ' : 'BAD'}  ${license.padEnd(18)} ${name}@${version}`);
if (rows.some((row) => !row.ok)) process.exit(1);
