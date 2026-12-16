import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { LineSplitter, SlowlogParser } from '../core/parse.ts';

/**
 * Stream one input (path or "-" for stdin) through the parser. Gzip is detected
 * from the magic bytes, not the file name, so rotated .gz files and piped
 * `zcat`-less input both work. Returns the bytes read before decompression.
 */
export async function feedSource(path: string, parser: SlowlogParser, name = path, input?: Readable): Promise<{ lines: number; bytes: number }> {
  const src: Readable = input ?? (path === '-' ? process.stdin : createReadStream(path, { highWaterMark: 1 << 20 }));
  const it = src[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
  const headChunks: Buffer[] = [];
  let headLen = 0;
  let bytes = 0;
  while (headLen < 2) {
    const r = await it.next();
    if (r.done) break;
    if (r.value.length === 0) continue;
    headChunks.push(r.value);
    headLen += r.value.length;
    bytes += r.value.length;
  }
  const head = headChunks.length === 0 ? undefined : headChunks.length === 1 ? headChunks[0] : Buffer.concat(headChunks);
  const raw = Readable.from((async function* () {
    if (head) yield head;
    for (let r = await it.next(); !r.done; r = await it.next()) {
      bytes += r.value.length;
      yield r.value;
    }
  })());
  const gz = head !== undefined && head.length >= 2 && head[0] === 0x1f && head[1] === 0x8b;
  const stream = gz ? raw.pipe(createGunzip()) : raw;
  if (gz) raw.on('error', (e) => stream.destroy(e));

  const before = parser.lines;
  parser.begin(name);
  const decoder = new TextDecoder('utf-8');
  const splitter = new LineSplitter((l) => parser.push(l));
  for await (const chunk of stream as AsyncIterable<Buffer>) splitter.write(decoder.decode(chunk, { stream: true }));
  splitter.write(decoder.decode());
  splitter.end();
  parser.end();
  return { lines: parser.lines - before, bytes };
}
