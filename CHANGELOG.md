# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.1.1] - 2026-12-17

### Fixed

- Impossible calendar dates, clock values and year 0000 in slowlog headers are
  rejected as `bad-timestamp` warnings instead of producing entries that crash
  the timeline.
- Timeline labels keep four-digit years below 100, and timelines stay within 240
  buckets at exact boundary spans even when the range is not bucket-aligned.
- Gzip inputs whose magic bytes arrive in separate streaming chunks are detected
  as gzip in both the CLI and the browser analyzer.
- Deep stacks no longer overflow the call stack when building, laying out,
  packing, or searching flame graphs.
- Folded-stack labels escape `;` in included paths and component ids; Markdown
  tables escape `|` in code cells; warning and terminal clipping no longer split
  Unicode surrogate pairs; empty Markdown reports include parser warnings.
- Relative paths without `/` no longer lose the last character of their
  component slug.
- CLI output write failures return exit code 1 with a one-line error instead of
  an uncaught stack trace; empty input returns exit code 3.

## [0.1.0] - 2026-12-16

### Added

- Streaming PHP-FPM slowlog parser for PHP 7.x and 8.x output: optional
  microsecond timestamps (`log_level = debug`), `script_filename`, frames with
  addresses, `???` frames, include frames, CRLF and BOM, files cut by rotation.
  Malformed lines become warnings with `file:line`, never errors.
- Multi-file input, stdin, and gzip detected from magic bytes.
- Attribution of every entry to a component (core, plugin, mu-plugin, theme,
  drop-in, Composer package) using call-site semantics, with WooCommerce looked
  through to the calling extension and `db.php` / Query Monitor skipped.
- Wait classes for the blocking frame: External HTTP, Database, Object cache,
  Lock wait, SMTP, Sleep, Filesystem, Image processing, PHP CPU.
- Entry point detection: front-end, REST API, admin-ajax, wc-ajax, wp-cron,
  wp-admin, xmlrpc, login.
- Truncation detection for stacks cut at `request_slowlog_trace_depth`.
- Outputs: terminal table, Markdown, JSON, flamegraph.pl folded stacks, and a
  self-contained HTML report with an SVG flame graph (zoom, search, keyboard
  navigation) and a per-minute timeline.
- Browser analyzer on GitHub Pages using the same core, with synthetic samples.
- Tests: unit, property and fuzz (fast-check), golden outputs; parser benchmark.

[0.1.1]: https://github.com/iammehedi1/slowlog-lens/releases/tag/v0.1.1
[0.1.0]: https://github.com/iammehedi1/slowlog-lens/releases/tag/v0.1.0
