// Regenerate examples/out/ with the bundled CLI (the same file `npx` runs).
// CI re-runs this and fails if the committed outputs differ.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const cli = (...args) => execFileSync(process.execPath, ['dist/slowlog-lens.mjs', ...args], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
mkdirSync('examples/out', { recursive: true });

const store = ['examples/northwind-store.slow.log'];
const title = ['--title', 'Northwind Outfitters (synthetic WooCommerce store)'];
writeFileSync('examples/out/northwind-store.txt', cli(...store));
cli(...store, ...title, '-o', 'examples/out/northwind-store.html');
cli(...store, ...title, '-o', 'examples/out/northwind-store.md');
cli(...store, '-o', 'examples/out/northwind-store.json');
cli(...store, '-o', 'examples/out/northwind-store.folded');

const legacy = ['examples/harbor-legacy-php74.slow.log'];
writeFileSync('examples/out/harbor-legacy-php74.txt', cli(...legacy));
cli(...legacy, '--title', 'Harbor and Hearth (synthetic PHP 7.4 site, trace depth 20)', '-o', 'examples/out/harbor-legacy-php74.html');
cli(...legacy, '-o', 'examples/out/harbor-legacy-php74.json');

// Rotated pair (gzip + plain) must give the same findings as the single file.
cli('examples/rotated/northwind-store.slow.log.1.gz', 'examples/rotated/northwind-store.slow.log', '-o', 'examples/out/northwind-rotated.json');
console.log('examples/out regenerated');
