# Release notes

## v0.1.1 (2026-12-17)

Hardening pass over the parser, analyzer, renderers, CLI and browser reader.
The fixes are listed in the CHANGELOG under 0.1.1. The parser, analyzer,
renderer, CLI and flame-model fixes are covered by regression tests in the
existing test suite (43 tests now). The browser gzip chunking path and the
iterative browser search share the fixed logic but are not covered by DOM or
browser tests here.

### Not verified

- CI matrix and the `npx github:` job have not been re-run for this uncommitted
  change.
- Browser checks (Playwright) were not re-run; the browser gzip chunking fix was
  verified by code inspection and the shared streaming logic, not in a browser.

## v0.1.0 (2026-12-16)

**Tested commit:** `73ccd199806a23794fd3944b11f4e7b17552a814` (the release tag points at the commit that adds this file; it changes only this document).

### Checks run locally (macOS arm64, Node 24.24, npm 11.21)

| Check | Command | Result |
|---|---|---|
| Typecheck, strict | `npm run typecheck` | pass |
| Unit, property/fuzz, golden, CLI tests (28) | `npm test` | 28 pass, 0 fail |
| Bundle + examples regenerated, no drift | `npm run examples && git diff --exit-code -- dist examples` | no diff |
| `npx` from GitHub with npm 11, npm 10.9.2 and npm 10.8.2 | `npx github:iammehedi1/slowlog-lens --version` (and `npx npm@10.8.2 exec ...`) | `0.1.0`; a full-SHA ref fails on npm 10 (npm bug), branch and default refs work |
| Benchmark, 200 MB, 5 runs | `npm run bench` | median 1,003 ms, 199.5 MB/s (190 MB/s gzip); `bench/results.json` |
| Design detector | `impeccable detect http://127.0.0.1:11300/` | 0 findings after fixes; HTML report: 3 `cramped-padding` on `.tbl-wrap` judged false positives (cells have 10px/12px padding, measured) |

### Checks run in CI

Run: https://github.com/iammehedi1/slowlog-lens/actions/runs/49792191502 (success)

- Test matrix Node 20, 22, 24 on ubuntu-latest: `npm ci`, `npm run typecheck`, `FC_RUNS=1000 npm test`, `npm run bundle && node scripts/render-examples.mjs`, `git diff --exit-code -- dist examples`.
- Node 22 cell: 50 MB benchmark uploaded as the `bench-ci` artifact (not committed).
- npx job (Node 20, npm 10): `npx github:iammehedi1/slowlog-lens#main` prints the version, its output for `examples/harbor-legacy-php74.slow.log` equals the committed golden file, and it reads the rotated `.gz` sample.

### GitHub Pages

- Workflow run: https://github.com/iammehedi1/slowlog-lens/actions/runs/49792191568 (success)
- URL: https://iammehedi1.github.io/slowlog-lens/
- Publication: `curl` returned 200 for the page, `app.js`, `app.css`, the font, all four samples, both example HTML reports, the example JSON, `bench-results.json` and the favicon.
- Verification (Playwright, Chromium headless shell, against the published URL):
  - 1440x900 and 390x844: no console errors, no horizontal page overflow, no third-party requests, no interactive target under 32px (buttons and summaries are 44px tall).
  - Keyboard: 32 tab stops in logical order from the skip link through samples, downloads, culprit highlight buttons, details, search, the flame graph (single roving tab stop) and the timeline table; visible focus ring on every stop (flame frames show a 3px focus stroke on the rect).
  - Flame graph keyboard: Arrow Down three times, Enter zooms (Reset enabled, focus kept on the frame), Escape zooms out one level.
  - Search `curl_exec` reports 41% of slow requests; the culprit highlight button sets the search and `aria-pressed`.
  - Upload of `northwind-store.slow.log.1.gz` through the file input: 269 entries, processed in the tab.
  - Error state: pasting a PHP error line shows "No slowlog entries found" with guidance.

### Not verified / limits

- Safari and Firefox were not tested; only Chromium.
- No real production slowlogs were used; all inputs are synthetic, built from real WordPress/WooCommerce call shapes.
