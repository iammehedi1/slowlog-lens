// Parsing benchmark for the bundled CLI (the code users run).
//   node scripts/bench.mjs [sizeMB=200] [runs=5] [--out bench/results.json]
// Method: generate a seeded synthetic slowlog of sizeMB (repeated copies of the
// northwind sample with different seeds), then time `slowlog-lens -f json` end to
// end (process start, read, parse, attribute, aggregate, JSON render) with the
// output discarded. Report the median of `runs` runs, plus a gzip-input run.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync, createReadStream, createWriteStream } from 'node:fs';
import { cpus, platform, arch, totalmem } from 'node:os';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const out = outIdx === -1 ? undefined : args.splice(outIdx, 2)[1];
const sizeMB = Number(args[0] ?? 200);
const runs = Number(args[1] ?? 5);
const log = '.tmp/bench.log';

mkdirSync('.tmp', { recursive: true });
if (!existsSync(log) || Math.abs(statSync(log).size / 1048576 - sizeMB) > 5) {
  execFileSync('npx', ['tsx', 'scripts/gen-samples.ts', '--bench', String(sizeMB)], { stdio: 'inherit' });
}
if (!existsSync(`${log}.gz`) || statSync(`${log}.gz`).mtimeMs < statSync(log).mtimeMs) {
  await pipeline(createReadStream(log), createGzip({ level: 6 }), createWriteStream(`${log}.gz`));
}
const bytes = statSync(log).size;

function time(file) {
  const t0 = process.hrtime.bigint();
  const r = spawnSync(process.execPath, ['dist/slowlog-lens.mjs', '-f', 'json', file], { maxBuffer: 1 << 30, encoding: 'utf8' });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  if (r.status !== 0) throw new Error(r.stderr);
  return { ms, entries: JSON.parse(r.stdout).totals.entries };
}

time(log); // warm the page cache
const plain = Array.from({ length: runs }, () => time(log));
const gz = Array.from({ length: Math.max(1, Math.ceil(runs / 2)) }, () => time(`${log}.gz`));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const ms = median(plain.map((r) => r.ms));
const gzMs = median(gz.map((r) => r.ms));
let commit = 'unknown';
try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch {}

const result = {
  method: 'Wall time of `node dist/slowlog-lens.mjs -f json <file>` (process start to exit, output discarded), median of runs after one warm-up run. Input: seeded synthetic slowlog from scripts/gen-samples.ts --bench. MB = 1048576 bytes of uncompressed input.',
  date: new Date().toISOString().slice(0, 10),
  commit,
  node: process.versions.node,
  cpu: cpus()[0]?.model.trim() ?? 'unknown',
  cores: cpus().length,
  memGB: Math.round(totalmem() / 1073741824),
  os: `${platform()} ${arch()}`,
  sizeMB: bytes / 1048576,
  entries: plain[0].entries,
  runsMs: plain.map((r) => Math.round(r.ms)),
  medianMs: Math.round(ms),
  mbPerSec: Math.round((bytes / 1048576 / (ms / 1000)) * 10) / 10,
  entriesPerSec: Math.round(plain[0].entries / (ms / 1000)),
  gzipRunsMs: gz.map((r) => Math.round(r.ms)),
  gzipMbPerSec: Math.round((bytes / 1048576 / (gzMs / 1000)) * 10) / 10,
};
console.log(JSON.stringify(result, null, 2));
if (out) {
  mkdirSync(out.replace(/\/[^/]+$/, ''), { recursive: true });
  writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
}
