#!/usr/bin/env node
// slowlog-lens: bundled build of src/. Edit the sources, then `npm run bundle`.

// src/node/cli.ts
import { writeFileSync } from "node:fs";
import { basename as basename2, extname } from "node:path";
import { parseArgs } from "node:util";

// src/core/attribute.ts
var WAIT_LABEL = {
  http: "External HTTP",
  smtp: "SMTP",
  db: "Database",
  cache: "Object cache",
  lock: "Lock wait",
  sleep: "Sleep",
  filesystem: "Filesystem",
  image: "Image processing",
  cpu: "PHP CPU",
  unknown: "Unknown"
};
var CORE_ROOT_FILES = /* @__PURE__ */ new Set([
  "index.php",
  "wp-load.php",
  "wp-settings.php",
  "wp-blog-header.php",
  "wp-cron.php",
  "xmlrpc.php",
  "wp-login.php",
  "wp-activate.php",
  "wp-comments-post.php",
  "wp-mail.php",
  "wp-signup.php",
  "wp-trackback.php",
  "wp-links-opml.php"
]);
var DROP_INS = /* @__PURE__ */ new Set([
  "object-cache.php",
  "advanced-cache.php",
  "db.php",
  "db-error.php",
  "sunrise.php",
  "maintenance.php",
  "install.php",
  "php-error.php",
  "fatal-error-handler.php",
  "blog-deleted.php",
  "blog-inactive.php",
  "blog-suspended.php"
]);
var CONTENT = /\/([^/]+)\/(plugins|mu-plugins|themes)\/([^/]+)(?:\/(.*))?$/;
var VENDOR = /\/vendor\/([^/]+)\/([^/]+)(?:\/(.*))?$/;
var cache = /* @__PURE__ */ new Map();
var CORE = { kind: "core", slug: "core", id: "core" };
var PHP = { kind: "php", slug: "php", id: "php" };
function componentOf(file) {
  if (file === void 0) return PHP;
  const hit = cache.get(file);
  if (hit) return hit;
  const c = classifyPath(file.replace(/\\/g, "/"));
  if (cache.size > 5e4) cache.clear();
  cache.set(file, c);
  return c;
}
function classifyPath(p) {
  const m = CONTENT.exec(p);
  if (m && m[1] !== "wp-includes" && m[1] !== "wp-admin" && !/\/wp-(?:includes|admin)\//.test(p.slice(0, m.index + 1))) {
    const kind = m[2] === "plugins" ? "plugin" : m[2] === "mu-plugins" ? "mu-plugin" : "theme";
    const slug = m[4] === void 0 ? m[3].replace(/\.php$/, "") : m[3];
    return { kind, slug, id: `${kind}:${slug}`, rel: m[4] ?? m[3] };
  }
  if (/\/wp-(?:includes|admin)\//.test(p)) {
    const i = p.search(/\/wp-(?:includes|admin)\//);
    return { ...CORE, rel: p.slice(i + 1) };
  }
  const base = p.slice(p.lastIndexOf("/") + 1);
  if (base === "wp-config.php") return { kind: "config", slug: "wp-config.php", id: "config", rel: base };
  if (CORE_ROOT_FILES.has(base)) return { ...CORE, rel: base };
  if (DROP_INS.has(base)) return { kind: "drop-in", slug: base, id: `drop-in:${base}`, rel: base };
  const v = VENDOR.exec(p);
  if (v) {
    const slug = `${v[1]}/${v[2]}`;
    return { kind: "vendor", slug, id: `vendor:${slug}`, rel: v[3] ?? "" };
  }
  const slash = p.lastIndexOf("/");
  const dir = slash === -1 ? "" : p.slice(0, slash);
  const short = dir.split("/").slice(-2).join("/") || dir || base;
  return { kind: "other", slug: short, id: `other:${short}`, rel: base };
}
var DB_FNS = /* @__PURE__ */ new Set([
  "mysqli_query",
  "mysqli_real_query",
  "mysqli_multi_query",
  "mysqli_next_result",
  "mysqli_store_result",
  "mysqli_use_result",
  "mysqli_stmt_execute",
  "mysqli_real_connect",
  "mysqli_connect",
  "mysqli_ping",
  "mysql_query",
  "mysql_connect"
]);
var HTTP_FNS = /* @__PURE__ */ new Set([
  "curl_exec",
  "curl_multi_exec",
  "curl_multi_select",
  "curl_multi_info_read",
  "fsockopen",
  "pfsockopen",
  "stream_socket_client",
  "stream_select",
  "socket_connect",
  "socket_read",
  "gethostbyname",
  "gethostbynamel",
  "dns_get_record",
  "checkdnsrr",
  "getmxrr"
]);
var STREAM_READ_FNS = /* @__PURE__ */ new Set([
  "fread",
  "fgets",
  "fgetc",
  "fwrite",
  "fputs",
  "stream_get_contents",
  "stream_get_line",
  "feof",
  "fflush",
  "file_get_contents",
  "fopen",
  "file"
]);
var SLEEP_FNS = /* @__PURE__ */ new Set(["sleep", "usleep", "time_nanosleep", "time_sleep_until"]);
var LOCK_FNS = /* @__PURE__ */ new Set(["session_start", "flock", "sem_acquire", "session_write_close"]);
var FS_FNS = /* @__PURE__ */ new Set([
  "file_get_contents",
  "file_put_contents",
  "fopen",
  "fread",
  "fwrite",
  "fputs",
  "fgets",
  "fclose",
  "file",
  "readfile",
  "copy",
  "rename",
  "unlink",
  "rmdir",
  "mkdir",
  "touch",
  "scandir",
  "glob",
  "opendir",
  "readdir",
  "is_file",
  "is_dir",
  "file_exists",
  "filemtime",
  "filesize",
  "realpath",
  "is_readable",
  "is_writable",
  "fflush",
  "gzopen",
  "gzwrite",
  "gzread",
  "gzclose",
  "md5_file",
  "sha1_file",
  "hash_file",
  "chmod",
  "stat",
  "include",
  "include_once",
  "require",
  "require_once",
  "addfile",
  "addfromstring",
  "close",
  "extractto",
  "opcache_compile_file",
  "tempnam",
  "fseek",
  "ftruncate",
  "parse_ini_file",
  "simplexml_load_file"
]);
var IMAGE_FNS = /* @__PURE__ */ new Set([
  "imagecopyresampled",
  "imagecreatefromjpeg",
  "imagecreatefrompng",
  "imagecreatefromwebp",
  "imagejpeg",
  "imagepng",
  "imagewebp",
  "imageavif",
  "imagescale",
  "getimagesize",
  "exif_read_data",
  "readimage",
  "readimageblob",
  "writeimage",
  "writeimages",
  "resizeimage",
  "thumbnailimage",
  "scaleimage",
  "cropimage",
  "stripimage",
  "setimagecompressionquality",
  "getimageblob",
  "compositeimage",
  "sharpenimage"
]);
var CPU_FNS = /* @__PURE__ */ new Set([
  "preg_match",
  "preg_match_all",
  "preg_replace",
  "preg_replace_callback",
  "preg_split",
  "str_replace",
  "serialize",
  "unserialize",
  "json_encode",
  "json_decode",
  "maybe_unserialize",
  "array_map",
  "usort",
  "uasort",
  "array_merge",
  "in_array",
  "array_search",
  "md5",
  "sha1",
  "hash",
  "hash_hmac",
  "password_hash",
  "password_verify",
  "crypt",
  "gzcompress",
  "gzdeflate",
  "gzencode",
  "gzinflate",
  "iterator_to_array",
  "mb_convert_encoding",
  "htmlspecialchars",
  "strtr",
  "sprintf",
  "implode",
  "explode",
  "array_filter",
  "array_key_exists",
  "array_unique",
  "simplexml_load_string",
  "loadhtml",
  "loadxml",
  "savehtml",
  "dom_import_simplexml"
]);
var CACHE_FNS = /* @__PURE__ */ new Set([
  "get",
  "set",
  "setex",
  "mget",
  "mset",
  "del",
  "delete",
  "exists",
  "incr",
  "incrby",
  "decr",
  "expire",
  "connect",
  "pconnect",
  "select",
  "auth",
  "ping",
  "hget",
  "hset",
  "hmget",
  "hgetall",
  "getmulti",
  "setmulti",
  "add",
  "replace",
  "increment",
  "decrement",
  "flush",
  "flushdb",
  "pipeline",
  "exec",
  "multi",
  "evalsha",
  "scan",
  "unlink",
  "read",
  "write",
  "fread",
  "fwrite",
  "stream_socket_client",
  "fgets",
  "call"
]);
var CACHE_SITE = /(?:\/object-cache\.php$|redis|memcache|predis|relay)/i;
var HTTP_SITE = /(?:\/Requests\/|class-requests\.php|class-wp-http|class-http\.php|guzzlehttp\/|symfony\/http-client|http\.php$)/i;
var SMTP_SITE = /(?:PHPMailer\/|class-phpmailer|class-smtp)/i;
var DB_SITE = /(?:class-wpdb\.php|wp-db\.php|\/db\.php$|ludicrousdb|hyperdb)/i;
function classifyWait(frames) {
  const top = frames[0];
  if (!top) return "unknown";
  const fn = top.fn.toLowerCase();
  const site = top.file ?? "";
  const near = frames.slice(0, 4).map((f) => f.file ?? "").join("\n");
  if (SLEEP_FNS.has(fn)) return "sleep";
  if (DB_FNS.has(fn)) return "db";
  if ((fn === "execute" || fn === "query" || fn === "prepare" || fn === "exec") && (DB_SITE.test(site) || /pdo/i.test(site))) return "db";
  if (CACHE_FNS.has(fn) && CACHE_SITE.test(site)) return "cache";
  if (SMTP_SITE.test(near) && (HTTP_FNS.has(fn) || STREAM_READ_FNS.has(fn) || fn === "mail")) return "smtp";
  if (fn === "mail") return "smtp";
  if (HTTP_FNS.has(fn)) return "http";
  if (STREAM_READ_FNS.has(fn) && HTTP_SITE.test(near)) return "http";
  if (LOCK_FNS.has(fn)) return "lock";
  if (IMAGE_FNS.has(fn)) return "image";
  if (FS_FNS.has(fn)) return "filesystem";
  return classifyByName(fn);
}
function classifyByName(fn) {
  if (CPU_FNS.has(fn) || fn.startsWith("preg_") || fn.startsWith("array_")) return "cpu";
  if (fn.startsWith("image")) return "image";
  if (fn.startsWith("mysqli_")) return "db";
  if (fn.startsWith("curl_")) return "http";
  return "cpu";
}
function requestKind(e) {
  const script = (e.script ?? "").replace(/\\/g, "/");
  const base = script.slice(script.lastIndexOf("/") + 1);
  if (base === "admin-ajax.php") return "admin-ajax";
  if (base === "wp-cron.php") return "wp-cron";
  if (base === "xmlrpc.php") return "xmlrpc";
  if (base === "wp-login.php") return "login";
  if (/\/wp-admin\//.test(script)) return "wp-admin";
  for (const f of e.frames) {
    if (f.fn === "rest_api_loaded" || f.fn === "serve_request") return "rest-api";
    if (f.fn === "do_wc_ajax") return "wc-ajax";
  }
  if (base === "index.php" || base === "") return "front-end";
  return "other";
}
var DEFAULT_ATTRIBUTION = {
  passthrough: /* @__PURE__ */ new Set(["drop-in:db.php", "plugin:query-monitor", "plugin:debug-bar"]),
  platforms: /* @__PURE__ */ new Set(["plugin:woocommerce"])
};
var NEUTRAL = /* @__PURE__ */ new Set(["core", "config", "php"]);
function findCulprit(frames, opts = DEFAULT_ATTRIBUTION) {
  let platformAt = -1;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const c = componentOf(f.file);
    if (NEUTRAL.has(c.kind) || opts.passthrough.has(c.id)) continue;
    if (opts.platforms.has(c.id)) {
      if (platformAt === -1) platformAt = i;
      continue;
    }
    const result = at(frames, i, c);
    if (platformAt !== -1) result.via = componentOf(frames[platformAt].file).id;
    return result;
  }
  if (platformAt !== -1) return at(frames, platformAt, componentOf(frames[platformAt].file));
  const hook = hookCallback(frames);
  const call = frames[0]?.fn ?? "???";
  const core = { component: CORE, index: -1, call, path: hook ? `${hook} (hook callback) > ... -> ${call}` : frames.length > 1 ? `${frames[frames.length - 1].fn} > ... -> ${call}` : call };
  if (hook) core.hookCallback = hook;
  return core;
}
function at(frames, i, c) {
  const f = frames[i];
  const r = { component: c, index: i, call: f.fn, path: "" };
  const caller = frames[i + 1]?.fn;
  if (caller !== void 0) r.caller = caller;
  const rel = componentOf(f.file).rel;
  if (rel !== void 0) r.site = `${rel}:${f.line ?? "?"}`;
  let j = i;
  while (j + 1 < frames.length && componentOf(frames[j + 1].file).id === c.id) j++;
  const entry = frames[j + 1]?.fn;
  if (entry !== void 0 && j > i) r.entry = entry;
  const names = frames.slice(i + 1, j + 2).map((x) => x.fn).reverse();
  const shown = names.length > 4 ? [names[0], "...", ...names.slice(-2)] : names;
  r.path = [...shown].join(" > ") + (shown.length ? " -> " : "") + f.fn;
  return r;
}
function hookCallback(frames) {
  for (const f of frames) {
    if (f.file !== void 0 && /\/class-wp-hook\.php$/.test(f.file)) return f.fn;
  }
  return void 0;
}
function frameOwner(frames, i, wait) {
  if (i > 0) return componentOf(frames[i - 1].file);
  return wait === "cpu" && !CPU_FNS.has(frames[0].fn.toLowerCase()) ? componentOf(frames[0].file) : PHP;
}
function isInclude(fn) {
  return fn === "require" || fn === "require_once" || fn === "include" || fn === "include_once";
}

// src/core/analyze.ts
var TRUNCATED_ROOT = "[truncated]";
var TRUNCATED_COMPONENT = { kind: "other", slug: "truncated stack", id: "truncated" };
var MAX_WARNING_SAMPLES = 20;
var Analyzer = class {
  opts;
  entries = 0;
  frames = 0;
  truncated = 0;
  maxDepth = 0;
  first = "";
  last = "";
  pids = /* @__PURE__ */ new Set();
  pools = /* @__PURE__ */ new Map();
  kinds = /* @__PURE__ */ new Map();
  waits = /* @__PURE__ */ new Map();
  culprits = /* @__PURE__ */ new Map();
  blocking = /* @__PURE__ */ new Map();
  folded = /* @__PURE__ */ new Map();
  minutes = /* @__PURE__ */ new Map();
  minuteCulprits = /* @__PURE__ */ new Map();
  sources = /* @__PURE__ */ new Map();
  warningCodes = /* @__PURE__ */ new Map();
  warningSamples = [];
  warningCount = 0;
  constructor(opts = {}) {
    this.opts = {
      attribution: opts.attribution ?? DEFAULT_ATTRIBUTION,
      version: opts.version ?? "0.0.0",
      timelineSeries: opts.timelineSeries ?? 6,
      ...opts.pools ? { pools: opts.pools } : {}
    };
  }
  /** Record per-source line counts (call once per source after parsing it). */
  source(name, lines) {
    const s = this.sources.get(name) ?? { name, lines: 0, entries: 0 };
    s.lines += lines;
    this.sources.set(name, s);
  }
  warning(w) {
    this.warningCount++;
    inc(this.warningCodes, w.code);
    if (this.warningSamples.length < MAX_WARNING_SAMPLES) this.warningSamples.push(w);
  }
  entry(e) {
    if (this.opts.pools && !this.opts.pools.has(e.pool)) return;
    const frames = e.frames;
    this.entries++;
    this.frames += frames.length;
    if (frames.length > this.maxDepth) this.maxDepth = frames.length;
    if (this.first === "" || e.time < this.first) this.first = e.time;
    if (e.time > this.last) this.last = e.time;
    this.pids.add(`${e.pool}\0${e.pid}`);
    inc(this.pools, e.pool);
    const src = this.sources.get(e.source) ?? { name: e.source, lines: 0, entries: 0 };
    src.entries++;
    this.sources.set(e.source, src);
    const wait = classifyWait(frames);
    const kind = requestKind(e);
    inc(this.waits, wait);
    inc(this.kinds, kind);
    const truncated = isTruncated(e);
    const c = findCulprit(frames, this.opts.attribution);
    if (truncated && c.component.id === "core") c.component = TRUNCATED_COMPONENT;
    let acc = this.culprits.get(c.component.id);
    if (!acc) {
      acc = {
        id: c.component.id,
        kind: c.component.kind,
        slug: c.component.slug,
        count: 0,
        waits: /* @__PURE__ */ new Map(),
        kinds: /* @__PURE__ */ new Map(),
        via: /* @__PURE__ */ new Map(),
        sites: /* @__PURE__ */ new Map(),
        first: e.time,
        last: e.time
      };
      this.culprits.set(c.component.id, acc);
    }
    acc.count++;
    inc(acc.waits, wait);
    inc(acc.kinds, kind);
    if (c.via) inc(acc.via, c.via);
    if (e.time < acc.first) acc.first = e.time;
    if (e.time > acc.last) acc.last = e.time;
    const path = c.path;
    const site = c.site ?? "";
    const sk = `${path}\0${site}`;
    const row = acc.sites.get(sk);
    if (row) row.count++;
    else acc.sites.set(sk, { path, site, count: 1, example: `${e.source}:${e.line}` });
    const top = frames[0];
    const bk = `${top.fn}\0${wait}`;
    let b = this.blocking.get(bk);
    if (!b) {
      b = { fn: top.fn, wait, count: 0, sites: /* @__PURE__ */ new Map() };
      this.blocking.set(bk, b);
    }
    b.count++;
    const owner = componentOf(top.file);
    const bsk = `${owner.id}\0${owner.rel ?? ""}:${top.line ?? "?"}`;
    const bs = b.sites.get(bsk);
    if (bs) bs.count++;
    else b.sites.set(bsk, { owner: owner.id, site: `${owner.rel ?? "???"}:${top.line ?? "?"}`, count: 1 });
    if (truncated) this.truncated++;
    const labels = truncated ? [TRUNCATED_ROOT] : [];
    for (let i = frames.length - 1; i >= 0; i--) labels.push(frameLabel(frames, i, wait));
    inc(this.folded, labels.join(";"));
    const minute = e.time.slice(0, 16);
    let m = this.minutes.get(minute);
    if (!m) this.minutes.set(minute, m = /* @__PURE__ */ new Map());
    inc(m, wait);
    let mc = this.minuteCulprits.get(minute);
    if (!mc) this.minuteCulprits.set(minute, mc = /* @__PURE__ */ new Map());
    inc(mc, c.component.id);
  }
  result() {
    const total = this.entries;
    const culprits = [...this.culprits.values()].sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)).map((a) => ({
      id: a.id,
      kind: a.kind,
      slug: a.slug,
      count: a.count,
      share: ratio(a.count, total),
      waits: sorted(a.waits),
      requestKinds: sorted(a.kinds),
      via: sorted(a.via),
      sites: [...a.sites.values()].sort((x, y) => y.count - x.count || x.path.localeCompare(y.path)).slice(0, 5),
      first: a.first,
      last: a.last
    }));
    const blocking = [...this.blocking.values()].sort((a, b) => b.count - a.count || a.fn.localeCompare(b.fn)).map((b) => ({
      fn: b.fn,
      wait: b.wait,
      count: b.count,
      share: ratio(b.count, total),
      sites: [...b.sites.values()].sort((x, y) => y.count - x.count || x.site.localeCompare(y.site)).slice(0, 3)
    }));
    return {
      tool: { name: "slowlog-lens", version: this.opts.version },
      sources: [...this.sources.values()],
      totals: {
        entries: total,
        frames: this.frames,
        truncated: this.truncated,
        maxDepth: this.maxDepth,
        pids: this.pids.size,
        lines: [...this.sources.values()].reduce((n, s) => n + s.lines, 0),
        warnings: this.warningCount
      },
      range: total ? { first: this.first, last: this.last } : null,
      pools: sorted(this.pools),
      requestKinds: sorted(this.kinds),
      waits: sorted(this.waits),
      culprits,
      blocking,
      timeline: this.timeline(culprits),
      folded: [...this.folded.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
      warnings: { byCode: sorted(this.warningCodes), samples: this.warningSamples }
    };
  }
  timeline(culprits) {
    if (this.entries === 0) return { bucketMinutes: 1, buckets: [], byWait: [], byCulprit: [] };
    const start = toMinutes(this.first.slice(0, 16));
    const end = toMinutes(this.last.slice(0, 16));
    const span = end - start + 1;
    const allowed = [1, 5, 10, 15, 30, 60, 180, 360, 720, 1440];
    let bucketMinutes = allowed.find((b) => {
      const f = Math.floor(start / b) * b;
      return Math.floor((end - f) / b) + 1 <= 240;
    });
    if (bucketMinutes === void 0) bucketMinutes = Math.ceil(span / 239 / 1440) * 1440;
    const first = Math.floor(start / bucketMinutes) * bucketMinutes;
    const n = Math.floor((end - first) / bucketMinutes) + 1;
    const buckets = Array.from({ length: n }, (_, i) => fromMinutes(first + i * bucketMinutes));
    const fill = (src, keys, other) => {
      const series = new Map(keys.map((k) => [k, new Array(n).fill(0)]));
      const rest = new Array(n).fill(0);
      for (const [minute, counts] of src) {
        const idx = Math.floor((toMinutes(minute) - first) / bucketMinutes);
        for (const [k, v] of counts) {
          const s = series.get(k);
          if (s) s[idx] += v;
          else rest[idx] += v;
        }
      }
      const out = [...series].map(([key, counts]) => ({ key, counts }));
      if (other && rest.some((v) => v > 0)) out.push({ key: "other", counts: rest });
      return out;
    };
    const waitKeys = sorted(this.waits).map((w) => w.key);
    const culpritKeys = culprits.slice(0, this.opts.timelineSeries).map((c) => c.id);
    return {
      bucketMinutes,
      buckets,
      byWait: fill(this.minutes, waitKeys, false),
      byCulprit: fill(this.minuteCulprits, culpritKeys, true)
    };
  }
};
function isTruncated(e) {
  if (!e.script) return false;
  const bottom = e.frames[e.frames.length - 1];
  if (!bottom?.file) return true;
  return basename(bottom.file) !== basename(e.script);
}
function frameLabel(frames, i, wait) {
  const f = frames[i];
  let name = f.fn;
  if (isInclude(f.fn) && i > 0) {
    const body = frames[i - 1].file;
    if (body) name += ` ${componentOf(body).rel ?? basename(body)}`;
  }
  const owner = frameOwner(frames, i, wait);
  const label = owner.kind === "core" || owner.kind === "config" ? name : owner.kind === "php" ? `${name} [php:${wait}]` : `${name} [${owner.id}]`;
  return label.replace(/;/g, ":");
}
function basename(p) {
  const s = p.replace(/\\/g, "/");
  return s.slice(s.lastIndexOf("/") + 1);
}
function inc(m, k, by = 1) {
  m.set(k, (m.get(k) ?? 0) + by);
}
function sorted(m) {
  return [...m].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
function ratio(n, d) {
  return d === 0 ? 0 : Math.round(n / d * 1e4) / 1e4;
}
function toMinutes(t) {
  const d = /* @__PURE__ */ new Date(0);
  d.setUTCFullYear(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10));
  d.setUTCHours(+t.slice(11, 13), +t.slice(14, 16), 0, 0);
  return d.getTime() / 6e4;
}
function fromMinutes(m) {
  return new Date(m * 6e4).toISOString().slice(0, 16);
}

// src/core/parse.ts
var MONTHS = {
  Jan: "01",
  Feb: "02",
  Mar: "03",
  Apr: "04",
  May: "05",
  Jun: "06",
  Jul: "07",
  Aug: "08",
  Sep: "09",
  Oct: "10",
  Nov: "11",
  Dec: "12"
};
var HEADER = /^\[(\d{1,2})-([A-Za-z]{3})-(\d{4}) (\d{2}):(\d{2}):(\d{2})(?:\.\d+)?\]\s+\[pool ([^\]]*)\] pid (\d+)\s*$/;
var FRAME = /^\[0x[0-9a-fA-F]+\] (\S+)(?: (?:(.+):(\d+)|\?\?\?))?\s*$/;
var SCRIPT = /^script_filename = (.*)$/;
var MAX_WARNING_TEXT = 160;
var SlowlogParser = class {
  constructor(sink) {
    this.sink = sink;
  }
  sink;
  current;
  lineNo = 0;
  source = "";
  lines = 0;
  begin(source) {
    this.flush();
    this.source = source;
    this.lineNo = 0;
  }
  push(raw) {
    this.lineNo++;
    this.lines++;
    let line = raw;
    if (this.lineNo === 1 && line.charCodeAt(0) === 65279) line = line.slice(1);
    if (line.endsWith("\r")) line = line.slice(0, -1);
    if (line.trim() === "") {
      this.flush();
      return;
    }
    if (line.charCodeAt(0) === 91) {
      const f = FRAME.exec(line);
      if (f) {
        if (!this.current) return this.warn("orphan-line", line);
        const frame = { fn: stripParens(f[1]) };
        if (f[2] !== void 0) {
          frame.file = f[2];
          frame.line = Number(f[3]);
        }
        this.current.frames.push(frame);
        return;
      }
      const h = HEADER.exec(line);
      if (h) {
        this.flush();
        const month = MONTHS[capitalize(h[2])];
        const day = Number(h[1]);
        const year = Number(h[3]);
        const hour = Number(h[4]);
        const minute = Number(h[5]);
        const second = Number(h[6]);
        if (!month || !validTimestamp(year, Number(month), day, hour, minute, second)) {
          return this.warn("bad-timestamp", line);
        }
        this.current = {
          time: `${h[3]}-${month}-${h[1].padStart(2, "0")}T${h[4]}:${h[5]}:${h[6]}`,
          pool: h[7],
          pid: Number(h[8]),
          frames: [],
          source: this.source,
          line: this.lineNo
        };
        return;
      }
    }
    const s = SCRIPT.exec(line);
    if (s) {
      if (!this.current) return this.warn("orphan-line", line);
      this.current.script = s[1].trim();
      return;
    }
    this.warn("unknown-line", line);
  }
  /** Flush the pending entry (end of a source file). */
  end() {
    this.flush();
  }
  flush() {
    const e = this.current;
    if (!e) return;
    this.current = void 0;
    if (e.frames.length === 0) {
      this.sink.warning({ code: "empty-entry", source: e.source, line: e.line, text: `pool ${e.pool} pid ${e.pid}` });
      return;
    }
    this.sink.entry(e);
  }
  warn(code, text) {
    this.sink.warning({
      code,
      source: this.source,
      line: this.lineNo,
      text: clip(text, MAX_WARNING_TEXT) + (text.length > MAX_WARNING_TEXT ? "..." : "")
    });
  }
};
function validTimestamp(year, month, day, hour, minute, second) {
  if (year < 1 || hour > 23 || minute > 59 || second > 59 || day < 1) return false;
  const d = /* @__PURE__ */ new Date(0);
  d.setUTCFullYear(year, month, 0);
  return day <= d.getUTCDate();
}
function clip(s, max) {
  if (s.length <= max) return s;
  const end = isHighSurrogate(s.charCodeAt(max - 1)) ? max - 1 : max;
  return s.slice(0, end);
}
function isHighSurrogate(code) {
  return code >= 55296 && code <= 56319;
}
function stripParens(fn) {
  return fn.endsWith("()") ? fn.slice(0, -2) : fn;
}
function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}
var LineSplitter = class {
  constructor(onLine) {
    this.onLine = onLine;
  }
  onLine;
  rest = "";
  write(chunk) {
    const text = this.rest + chunk;
    let start = 0;
    let nl = text.indexOf("\n", start);
    while (nl !== -1) {
      this.onLine(text.slice(start, nl));
      start = nl + 1;
      nl = text.indexOf("\n", start);
    }
    this.rest = text.slice(start);
  }
  end() {
    if (this.rest !== "") this.onLine(this.rest);
    this.rest = "";
  }
};

// src/core/flame.ts
var OWNER = / \[([^\]]+)\]$/;
function splitLabel(label) {
  const m = OWNER.exec(label);
  return m ? { name: label.slice(0, m.index), owner: m[1] } : { name: label, owner: "core" };
}
function buildFlameTree(folded) {
  const root = { name: "all", owner: "root", value: 0, children: [] };
  for (const [stack, count] of folded) {
    root.value += count;
    let node = root;
    for (const label of stack.split(";")) {
      const { name, owner } = splitLabel(label);
      let child = node.children.find((c) => c.name === name && c.owner === owner);
      if (!child) {
        child = { name, owner, value: 0, children: [] };
        node.children.push(child);
      }
      child.value += count;
      node = child;
    }
  }
  sortTree(root);
  return root;
}
function sortTree(root) {
  const compare = (a, b) => b.value - a.value || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const stack = [root];
  for (let n = stack.pop(); n; n = stack.pop()) {
    n.children.sort(compare);
    for (const c of n.children) stack.push(c);
  }
}
var SLOTS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
var NEUTRAL2 = { core: "#d9dde3", php: "#e9e2d6", other: "#c3c8cf", root: "#f1f3f5", truncated: "#f6efe0" };
function tint(hex, amount = 0.34) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(255 - (255 - c) * amount);
  const r = mix(n >> 16 & 255), g = mix(n >> 8 & 255), b = mix(n & 255);
  return "#" + (1 << 24 | r << 16 | g << 8 | b).toString(16).slice(1);
}
function ownerColors(rankedOwners) {
  const slot = /* @__PURE__ */ new Map();
  for (const id of rankedOwners) {
    if (slot.size >= SLOTS.length) break;
    if (id === "core" || id.startsWith("php") || id === "config") continue;
    slot.set(id, SLOTS[slot.size]);
  }
  return (owner, name) => {
    const s = slot.get(owner);
    if (s) return { fill: tint(s), stroke: s, text: "#14171c" };
    if (owner === "root") return name === "[truncated]" ? { fill: NEUTRAL2.truncated, stroke: "#b8a16a", text: "#14171c" } : { fill: NEUTRAL2.root, stroke: "#c9ced6", text: "#14171c" };
    if (owner === "core" || owner === "config") return { fill: NEUTRAL2.core, stroke: "#b4bbc5", text: "#14171c" };
    if (owner.startsWith("php")) return { fill: NEUTRAL2.php, stroke: "#bfb29b", text: "#14171c" };
    return { fill: NEUTRAL2.other, stroke: "#9aa2ad", text: "#14171c" };
  };
}
function indexTree(root) {
  const nodes = [];
  const parent = /* @__PURE__ */ new Map();
  const stack = [root];
  for (let n = stack.pop(); n; n = stack.pop()) {
    nodes.push(n);
    for (let i = n.children.length - 1; i >= 0; i--) {
      const c = n.children[i];
      parent.set(c, n);
      stack.push(c);
    }
  }
  return { nodes, parent };
}
function layoutFlame(root, opts) {
  const { nodes, parent } = indexTree(root);
  const id = new Map(nodes.map((n, i) => [n, i]));
  const rowH = opts.rowHeight ?? 20;
  const minW = opts.minWidth ?? 0.6;
  const rects = [];
  const zoom = opts.zoom ?? root;
  const chain = [];
  for (let n = zoom; n; n = parent.get(n)) chain.unshift(n);
  chain.forEach((n, depth) => {
    if (n !== zoom) rects.push({ id: id.get(n), x: 0, y: depth * rowH, w: opts.width, depth, node: n, ancestor: true });
  });
  const stack = [[zoom, 0, opts.width, chain.length - 1]];
  for (let next = stack.pop(); next; next = stack.pop()) {
    const [n, x, w, depth] = next;
    rects.push({ id: id.get(n), x, y: depth * rowH, w, depth, node: n, ancestor: false });
    const children = [];
    let cx = x;
    for (const c of n.children) {
      const cw = c.value / n.value * w;
      if (cw >= minW) children.push([c, cx, cw, depth + 1]);
      cx += cw;
    }
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
  }
  return rects;
}
function flameSvg(rects, opts) {
  const rowH = opts.rowHeight ?? 20;
  const cw = opts.charWidth ?? 7.25;
  const depth = rects.reduce((d, r) => Math.max(d, r.depth), 0) + 1;
  const h = depth * rowH;
  const out = [
    `<svg class="flame-svg" xmlns="http://www.w3.org/2000/svg" width="${opts.width}" height="${h}" viewBox="0 0 ${opts.width} ${h}" role="group" aria-label="Flame graph">`
  ];
  for (const r of rects) {
    const c = opts.color(r.node.owner, r.node.name);
    const pct2 = opts.total ? r.node.value / opts.total * 100 : 0;
    const label = r.node.name;
    const owner = ownerLabel(r.node.owner);
    const title = `${label}${owner ? ` (${owner})` : ""}: ${r.node.value} ${r.node.value === 1 ? "sample" : "samples"}, ${fmtPct(pct2)}`;
    const w = Math.max(r.w - 1, 0.5);
    const text = fitLabel(label, r.w - 8, cw);
    out.push(
      `<g class="fr${r.ancestor ? " anc" : ""}" data-id="${r.id}" tabindex="-1" aria-label="${esc(title)}"><title>${esc(title)}</title><rect x="${n2(r.x)}" y="${r.y}" width="${n2(w)}" height="${rowH - 2}" rx="2" fill="${c.fill}" stroke="${c.stroke}"/>` + (text ? `<text x="${n2(r.x + 4)}" y="${r.y + rowH / 2 + 3}" fill="${c.text}">${esc(text)}</text>` : "") + `</g>`
    );
  }
  out.push("</svg>");
  return out.join("");
}
function fitLabel(label, px, cw) {
  const max = Math.floor(px / cw);
  if (max < 3) return "";
  const chars = Array.from(label);
  if (chars.length <= max) return label;
  return chars.slice(0, max - 1).join("") + "\u2026";
}
function ownerLabel(owner) {
  if (owner === "core" || owner === "root") return "";
  if (owner.startsWith("php:")) return `PHP internal, ${owner.slice(4)}`;
  return owner;
}
function fmtPct(p) {
  if (p === 0) return "0%";
  if (p < 0.1) return "<0.1%";
  return p >= 10 ? `${p.toFixed(0)}%` : `${p.toFixed(1)}%`;
}
function n2(v) {
  return String(Math.round(v * 100) / 100);
}
function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// src/core/render/common.ts
function pct(n, digits = 1) {
  return `${(n * 100).toFixed(digits)}%`;
}
function waitLabel(key) {
  return WAIT_LABEL[key] ?? key;
}
function waitMix(waits, total, max = 2) {
  return waits.slice(0, max).map((w) => `${waitLabel(w.key)} ${pct(w.count / total, 0)}`).join(", ");
}
function culpritName(c) {
  switch (c.kind) {
    case "core":
      return "WordPress core";
    case "plugin":
      return `${c.slug} (plugin)`;
    case "mu-plugin":
      return `${c.slug} (mu-plugin)`;
    case "theme":
      return `${c.slug} (theme)`;
    case "drop-in":
      return `${c.slug} (drop-in)`;
    case "vendor":
      return `${c.slug} (Composer package)`;
    default:
      return c.id === "truncated" ? "Unknown (stack truncated)" : c.id;
  }
}
function fmtTime(t, seconds = false) {
  return t.replace("T", " ").slice(0, seconds ? 19 : 16);
}
function rangeText(a) {
  if (!a.range) return "no entries";
  const { first, last } = a.range;
  return first.slice(0, 10) === last.slice(0, 10) ? `${fmtTime(first)} to ${last.slice(11, 16)}` : `${fmtTime(first)} to ${fmtTime(last)}`;
}
function headline(a) {
  const top = a.culprits[0];
  if (!top) return "No slowlog entries found.";
  const site = top.sites[0];
  const where = site ? ` Most common path: ${site.path}${site.site ? ` at ${site.site}` : ""}.` : "";
  const via = top.via[0] ? ` Called through ${top.via[0].key}.` : "";
  const lead = top.kind === "core" ? `WordPress core is on the blocking path of ${pct(top.share)} of slow requests (${top.count} of ${a.totals.entries}) with no third-party code below it` : `${culpritName(top)} is the likely culprit in ${pct(top.share)} of slow requests (${top.count} of ${a.totals.entries})`;
  return `${lead}, waiting on ${waitMix(top.waits, top.count)}.${where}${via}`;
}
function truncationNote(a) {
  if (a.totals.truncated === 0) return void 0;
  return `${a.totals.truncated} of ${a.totals.entries} stacks were cut at request_slowlog_trace_depth (deepest stack: ${a.totals.maxDepth} frames). Blocking frames are exact; a culprit is only missed when third-party code sits solely in the cut-off outer frames, and those requests are counted as "truncated stack" instead of core. Raise request_slowlog_trace_depth (default 20) to 50 or more for WordPress.`;
}

// src/core/render/charts.ts
function timelineSvg(tl, color, width, height = 168) {
  const n = tl.buckets.length;
  if (n === 0) return "";
  const padL = 34, padB = 22, padT = 8;
  const plotW = width - padL - 4;
  const plotH = height - padB - padT;
  const totals = tl.buckets.map((_, i) => tl.byCulprit.reduce((s, x) => s + (x.counts[i] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const bw = plotW / n;
  const gap = bw > 4 ? 1 : 0;
  const y = (v) => padT + plotH - v / top * plotH;
  const out = [`<svg class="tl-svg" xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Slow requests per ${tl.bucketMinutes === 1 ? "minute" : `${tl.bucketMinutes} minutes`}, peak ${max}">`];
  for (let v = 0; v <= top; v += step) {
    out.push(`<line class="grid" x1="${padL}" x2="${width - 4}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${padL - 6}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end">${v}</text>`);
  }
  for (let i = 0; i < n; i++) {
    let acc = 0;
    const x = padL + i * bw;
    const segs = [];
    for (const s of tl.byCulprit) {
      const v = s.counts[i] ?? 0;
      if (!v) continue;
      const y0 = y(acc), y1 = y(acc + v);
      const fill = s.key === "other" ? NEUTRAL2.other : color(s.key).stroke === "#b4bbc5" ? "#9aa3ae" : color(s.key).stroke;
      segs.push(`<rect x="${(x + gap / 2).toFixed(2)}" y="${y1.toFixed(2)}" width="${Math.max(bw - gap, 0.6).toFixed(2)}" height="${Math.max(y0 - y1 - (bw > 4 ? 0.5 : 0), 0.5).toFixed(2)}" fill="${fill}"/>`);
      acc += v;
    }
    if (segs.length) out.push(`<g class="tb" data-i="${i}"><title>${esc(`${fmtTime(tl.buckets[i])}: ${totals[i]} slow`)}</title>${segs.join("")}</g>`);
  }
  const every = Math.max(1, Math.ceil(90 / bw));
  const round = [1, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440].find((m) => m >= every * tl.bucketMinutes) ?? 1440;
  for (let i = 0; i < n; i++) {
    const t = tl.buckets[i];
    const minutes = +t.slice(11, 13) * 60 + +t.slice(14, 16);
    if (minutes % round !== 0) continue;
    const label = round >= 1440 ? t.slice(5, 10) : t.slice(11, 16);
    out.push(`<text class="ax" x="${(padL + i * bw + bw / 2).toFixed(1)}" y="${height - 6}" text-anchor="middle">${label}</text>`);
  }
  out.push(`<line class="base" x1="${padL}" x2="${width - 4}" y1="${y(0)}" y2="${y(0)}"/></svg>`);
  return out.join("");
}
function niceStep(max) {
  const raw = max / 3;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? p * 10;
}
function packTree(root) {
  const owners = [];
  const idx = /* @__PURE__ */ new Map();
  const intern = (owner) => {
    let i = idx.get(owner);
    if (i === void 0) {
      i = owners.push(owner) - 1;
      idx.set(owner, i);
    }
    return i;
  };
  let packed;
  const stack = [[root, null]];
  for (let top = stack.pop(); top; top = stack.pop()) {
    const [n, parent] = top;
    const node = [n.name, intern(n.owner), n.value, []];
    if (parent) parent.push(node);
    else packed = node;
    for (let i = n.children.length - 1; i >= 0; i--) stack.push([n.children[i], node[3]]);
  }
  return { owners, root: packed };
}

// src/generated/assets.ts
var VERSION = "0.1.0";
var CLIENT_JS = '"use strict";(()=>{var X=["#257de0","#f47230","#00b894","#f2a600","#ee7fac","#008a17","#6a4ce2","#ec4647"],M={core:"#d9dde3",php:"#e9e2d6",other:"#c3c8cf",root:"#f1f3f5",truncated:"#f6efe0"};function ce(e,r=.34){let o=parseInt(e.slice(1),16),t=a=>Math.round(255-(255-a)*r),s=t(o>>16&255),c=t(o>>8&255),m=t(o&255);return"#"+(1<<24|s<<16|c<<8|m).toString(16).slice(1)}function B(e){let r=new Map;for(let o of e){if(r.size>=X.length)break;o==="core"||o.startsWith("php")||o==="config"||r.set(o,X[r.size])}return(o,t)=>{let s=r.get(o);return s?{fill:ce(s),stroke:s,text:"#14171c"}:o==="root"?t==="[truncated]"?{fill:M.truncated,stroke:"#b8a16a",text:"#14171c"}:{fill:M.root,stroke:"#c9ced6",text:"#14171c"}:o==="core"||o==="config"?{fill:M.core,stroke:"#b4bbc5",text:"#14171c"}:o.startsWith("php")?{fill:M.php,stroke:"#bfb29b",text:"#14171c"}:{fill:M.other,stroke:"#9aa2ad",text:"#14171c"}}}function D(e){let r=[],o=new Map,t=[e];for(let s=t.pop();s;s=t.pop()){r.push(s);for(let c=s.children.length-1;c>=0;c--){let m=s.children[c];o.set(m,s),t.push(m)}}return{nodes:r,parent:o}}function Y(e,r){let{nodes:o,parent:t}=D(e),s=new Map(o.map((p,f)=>[p,f])),c=r.rowHeight??20,m=r.minWidth??.6,a=[],u=r.zoom??e,w=[];for(let p=u;p;p=t.get(p))w.unshift(p);w.forEach((p,f)=>{p!==u&&a.push({id:s.get(p),x:0,y:f*c,w:r.width,depth:f,node:p,ancestor:!0})});let x=[[u,0,r.width,w.length-1]];for(let p=x.pop();p;p=x.pop()){let[f,b,h,d]=p;a.push({id:s.get(f),x:b,y:d*c,w:h,depth:d,node:f,ancestor:!1});let g=[],y=b;for(let k of f.children){let v=k.value/f.value*h;v>=m&&g.push([k,y,v,d+1]),y+=v}for(let k=g.length-1;k>=0;k--)x.push(g[k])}return a}function Z(e,r){let o=r.rowHeight??20,t=r.charWidth??7.25,c=(e.reduce((a,u)=>Math.max(a,u.depth),0)+1)*o,m=[`<svg class="flame-svg" xmlns="http://www.w3.org/2000/svg" width="${r.width}" height="${c}" viewBox="0 0 ${r.width} ${c}" role="group" aria-label="Flame graph">`];for(let a of e){let u=r.color(a.node.owner,a.node.name),w=r.total?a.node.value/r.total*100:0,x=a.node.name,p=U(a.node.owner),f=`${x}${p?` (${p})`:""}: ${a.node.value} ${a.node.value===1?"sample":"samples"}, ${H(w)}`,b=Math.max(a.w-1,.5),h=le(x,a.w-8,t);m.push(`<g class="fr${a.ancestor?" anc":""}" data-id="${a.id}" tabindex="-1" aria-label="${P(f)}"><title>${P(f)}<\\/title><rect x="${I(a.x)}" y="${a.y}" width="${I(b)}" height="${o-2}" rx="2" fill="${u.fill}" stroke="${u.stroke}"/>`+(h?`<text x="${I(a.x+4)}" y="${a.y+o/2+3}" fill="${u.text}">${P(h)}<\\/text>`:"")+"<\\/g>")}return m.push("<\\/svg>"),m.join("")}function le(e,r,o){let t=Math.floor(r/o);if(t<3)return"";let s=Array.from(e);return s.length<=t?e:s.slice(0,t-1).join("")+"\\u2026"}function U(e){return e==="core"||e==="root"?"":e.startsWith("php:")?`PHP internal, ${e.slice(4)}`:e}function H(e){return e===0?"0%":e<.1?"<0.1%":e>=10?`${e.toFixed(0)}%`:`${e.toFixed(1)}%`}function I(e){return String(Math.round(e*100)/100)}function P(e){return e.replace(/[&<>"\']/g,r=>({"&":"&amp;","<":"&lt;",">":"&gt;",\'"\':"&quot;","\'":"&#39;"})[r])}function ee(e,r=!1){return e.replace("T"," ").slice(0,r?19:16)}function te(e,r,o,t=168){let s=e.buckets.length;if(s===0)return"";let c=34,m=22,a=8,u=o-c-4,w=t-m-a,x=e.buckets.map((l,_)=>e.byCulprit.reduce((C,F)=>C+(F.counts[_]??0),0)),p=Math.max(1,...x),f=ue(p),b=Math.ceil(p/f)*f,h=u/s,d=h>4?1:0,g=l=>a+w-l/b*w,y=[`<svg class="tl-svg" xmlns="http://www.w3.org/2000/svg" width="${o}" height="${t}" viewBox="0 0 ${o} ${t}" role="img" aria-label="Slow requests per ${e.bucketMinutes===1?"minute":`${e.bucketMinutes} minutes`}, peak ${p}">`];for(let l=0;l<=b;l+=f)y.push(`<line class="grid" x1="${c}" x2="${o-4}" y1="${g(l).toFixed(1)}" y2="${g(l).toFixed(1)}"/><text class="ax" x="${c-6}" y="${(g(l)+3.5).toFixed(1)}" text-anchor="end">${l}<\\/text>`);for(let l=0;l<s;l++){let _=0,C=c+l*h,F=[];for(let N of e.byCulprit){let q=N.counts[l]??0;if(!q)continue;let T=g(_),O=g(_+q),W=N.key==="other"?M.other:r(N.key).stroke==="#b4bbc5"?"#9aa3ae":r(N.key).stroke;F.push(`<rect x="${(C+d/2).toFixed(2)}" y="${O.toFixed(2)}" width="${Math.max(h-d,.6).toFixed(2)}" height="${Math.max(T-O-(h>4?.5:0),.5).toFixed(2)}" fill="${W}"/>`),_+=q}F.length&&y.push(`<g class="tb" data-i="${l}"><title>${P(`${ee(e.buckets[l])}: ${x[l]} slow`)}<\\/title>${F.join("")}<\\/g>`)}let k=Math.max(1,Math.ceil(90/h)),v=[1,5,10,15,30,60,120,180,360,720,1440].find(l=>l>=k*e.bucketMinutes)??1440;for(let l=0;l<s;l++){let _=e.buckets[l];if((+_.slice(11,13)*60+ +_.slice(14,16))%v!==0)continue;let F=v>=1440?_.slice(5,10):_.slice(11,16);y.push(`<text class="ax" x="${(c+l*h+h/2).toFixed(1)}" y="${t-6}" text-anchor="middle">${F}<\\/text>`)}return y.push(`<line class="base" x1="${c}" x2="${o-4}" y1="${g(0)}" y2="${g(0)}"/><\\/svg>`),y.join("")}function ue(e){let r=e/3,o=10**Math.floor(Math.log10(r));return[1,2,5,10].map(t=>t*o).find(t=>t>=r)??o*10}function ne(e){let r=s=>({name:s[0],owner:e.owners[s[1]],value:s[2],children:[]}),o=r(e.root),t=[[e.root,o]];for(let s=t.pop();s;s=t.pop()){let[c,m]=s;for(let a of c[3]){let u=r(a);m.children.push(u),t.push([a,u])}}return o}var re=20;function R(e){let r=getComputedStyle(e);return Math.max(e.clientWidth-parseFloat(r.paddingLeft)-parseFloat(r.paddingRight),280)}function oe(e){let r=[],o=e.querySelector("#sl-flame");o&&r.push(pe(o,e));let t=e.querySelector("#sl-timeline");return t&&r.push(de(t)),()=>r.forEach(s=>s())}function pe(e,r){let o=JSON.parse(e.querySelector(".flame-data").textContent),t=ne(o.tree),{nodes:s,parent:c}=D(t),m=new Map(s.map((n,i)=>[n,i])),a=B(o.owners),u=e.querySelector(".flame-box"),w=e.querySelector(".flame-detail"),x=e.querySelector(".flame-search"),p=e.querySelector(".flame-reset"),f=e.querySelector(".flame-match"),b=[...r.querySelectorAll("button.hl")],h=t.value,d=t,g=t,y=0,k="",v=()=>{y=R(u);let n=Y(t,{width:y,zoom:d,rowHeight:re});u.innerHTML=Z(n,{width:y,rowHeight:re,total:h,color:a}),p.disabled=d===t,u.querySelector(`[data-id="${m.get(g)}"]`)||(g=d),_(),F()},l=n=>u.querySelector(`g[data-id="${m.get(n)}"]`),_=()=>{u.querySelectorAll(\'g.fr[tabindex="0"]\').forEach(n=>n.setAttribute("tabindex","-1")),l(g)?.setAttribute("tabindex","0")},C=n=>{let i=c.get(n),$=U(n.owner);w.textContent=n===t?`All slow requests: ${h}. Click a frame or press Enter on it to zoom.`:`${n.name}${$?`  (${$})`:""}: ${n.value} ${n.value===1?"request":"requests"}, ${H(n.value/h*100)} of all${i&&i!==t?`, ${H(n.value/i.value*100)} of ${i.name}`:""}.`},F=()=>{let n=u.querySelector("svg");if(!n)return;let i=k.trim().toLowerCase();if(n.classList.toggle("searching",i!==""),!i){f.textContent="";return}let $=S=>S.name.toLowerCase().includes(i)||S.owner.toLowerCase().includes(i),L=0,A=[[t,!1]];for(let S=A.pop();S;S=A.pop()){let[E,J]=S,Q=E!==t&&$(E);Q&&!J&&(L+=E.value);for(let j=E.children.length-1;j>=0;j--)A.push([E.children[j],J||Q])}u.querySelectorAll("g.fr").forEach(S=>{let E=s[Number(S.getAttribute("data-id"))];S.classList.toggle("m",E!==void 0&&E!==t&&$(E))}),f.textContent=`${H(L/h*100)} of slow requests pass through a matching frame.`},N=n=>{let i=n?.closest?.("g.fr");return i?s[Number(i.getAttribute("data-id"))]:void 0},q=n=>{d=n.children.length||n===t?n:c.get(n)??t,g=n,v(),l(g)?.focus(),C(g)},T=n=>{!n||!l(n)||(g=n,_(),l(n).focus())},O=(n,i)=>{let $=c.get(n);if(!$)return;let L=$.children.filter(A=>l(A));return L[L.indexOf(n)+i]},W=n=>{let i=N(n.target);i&&q(i===d&&i!==t?c.get(i)??t:i)},se=n=>{let i=N(n.target);i&&C(i)},ie=n=>{let i=N(n.target);if(!i)return;let $=!0;switch(n.key){case"ArrowUp":T(c.get(i));break;case"ArrowDown":T(i.children.find(L=>l(L)));break;case"ArrowLeft":T(O(i,-1));break;case"ArrowRight":T(O(i,1));break;case"Home":T(d);break;case"Enter":case" ":q(i);break;case"Escape":d!==t?q(c.get(d)??t):$=!1;break;default:$=!1}$&&n.preventDefault()},ae=n=>{let i=N(n.target);i&&(g=i,C(i))},z=()=>{k=x.value,b.forEach(n=>n.setAttribute("aria-pressed",String(n.dataset.owner===k))),F()},K=()=>q(t),G=n=>{let i=n.target.closest("button.hl");i&&(x.value=i.getAttribute("aria-pressed")==="true"?"":i.dataset.owner??"",z(),x.value&&e.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"}))};u.addEventListener("click",W),u.addEventListener("mouseover",se),u.addEventListener("keydown",ie),u.addEventListener("focusin",ae),x.addEventListener("input",z),p.addEventListener("click",K),b.forEach(n=>n.addEventListener("click",G));let V=new ResizeObserver(()=>{Math.abs(R(u)-y)>1&&v()});return V.observe(u),v(),()=>{V.disconnect(),b.forEach(n=>n.removeEventListener("click",G)),x.removeEventListener("input",z),p.removeEventListener("click",K)}}function de(e){let r=JSON.parse(e.querySelector(".timeline-data").textContent),o=e.querySelector(".tl-box"),t=e.querySelector(".tl-detail"),s=B(r.owners),c=r.timeline,m=0,a=()=>{m=R(o),o.innerHTML=te(c,s,m,m<600?140:168)},u=x=>{let p=x.target.closest?.("g.tb");if(!p)return;let f=Number(p.getAttribute("data-i")),b=c.byCulprit.map(d=>({k:d.key,v:d.counts[f]??0})).filter(d=>d.v>0).map(d=>`${d.k==="other"?"Other":r.names[d.k]??d.k} ${d.v}`),h=c.buckets[f].replace("T"," ");t.textContent=`${h}: ${b.join(", ")}`};o.addEventListener("mouseover",u);let w=new ResizeObserver(()=>{Math.abs(R(o)-m)>1&&a()});return w.observe(o),a(),()=>w.disconnect()}oe(document);})();';
var REPORT_CSS = ':root{--bg: #f4f5f7;--surface: #ffffff;--sunk: #eef0f3;--ink: #14171c;--ink-2: #3d4550;--ink-3: #59626e;--line: #dce0e5;--line-2: #c4cad2;--focus: #1f5fd1;--mark: #fff1b8;--warn-bg: #fbf3e1;--warn-line: #e2c98d;--sans: "IBM Plex Sans", ui-sans-serif, -apple-system, "Segoe UI", sans-serif;--mono: "IBM Plex Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace;--r: 6px;color-scheme:light}*,*:before,*:after{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body.sl-standalone{margin:0;background:var(--bg);color:var(--ink);font:400 1rem/1.55 var(--sans)}::selection{background:#c9dafb;color:var(--ink)}:focus-visible{outline:2px solid var(--focus);outline-offset:2px;border-radius:3px}code,pre,.mono{font-family:var(--mono);font-size:.875em}a{color:var(--focus);text-underline-offset:3px;text-decoration-thickness:1px}a:hover{text-decoration-thickness:2px}.sl-skip{position:absolute;left:12px;top:-48px;z-index:10;padding:10px 14px;background:var(--ink);color:#fff;border-radius:var(--r);text-decoration:none}.sl-skip:focus{top:12px}.sl-report{max-width:1280px;margin:0 auto;padding:32px 24px 48px;color:var(--ink);font-family:var(--sans);font-variant-numeric:tabular-nums}.sl-report h1,.sl-report .r-title{font-size:1.75rem;line-height:1.2;font-weight:600;letter-spacing:-.01em;margin:0;text-wrap:balance}.sl-report h2{font-size:1.25rem;line-height:1.3;font-weight:600;margin:0}.sl-report h3{font-size:.8125rem;font-weight:600;color:var(--ink-2);margin:20px 0 8px}.sl-report p{margin:0}.r-head{display:grid;gap:12px;margin-bottom:24px}.r-note{color:var(--ink-2);font-size:.9375rem}.r-meta{display:flex;flex-wrap:wrap;gap:8px 32px;margin:4px 0 0;padding:14px 16px;background:var(--surface);border:1px solid var(--line);border-radius:var(--r)}.r-meta div{min-width:0}.r-meta dt{font-size:.75rem;color:var(--ink-3)}.r-meta dd{margin:0;font-family:var(--mono);font-size:.875rem;overflow-wrap:anywhere}.r-verdict{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:22px 24px 20px;margin-bottom:32px;display:grid;gap:10px}.r-verdict h2{font-size:.875rem;color:var(--ink-2);font-weight:600}.v-name{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 12px;font-size:1.625rem;line-height:1.2;font-weight:600;letter-spacing:-.01em}.v-name .sw{width:14px;height:14px;align-self:center}.v-share{font-weight:600}.v-of{font-weight:400;color:var(--ink-2);font-size:1rem;letter-spacing:0}.v-text{max-width:64ch;color:var(--ink-2)}.v-path{font-size:.9375rem;overflow-wrap:anywhere}.v-path code{background:var(--sunk);padding:2px 6px;border-radius:4px}.v-site{color:var(--ink-2)}.strip{display:flex;gap:2px;height:12px;margin-top:8px;border-radius:3px;overflow:hidden}.strip span{background:var(--c);min-width:2px}.r-sec{margin-bottom:36px;min-width:0}.sec-head{display:grid;gap:4px;margin-bottom:14px}.sec-head p{color:var(--ink-2);font-size:.9375rem;max-width:58ch}.more{color:var(--ink-3);font-size:.875rem;margin-top:8px!important}.r-split{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:32px}.tbl-wrap{overflow-x:auto;background:var(--surface);border:1px solid var(--line);border-radius:var(--r)}.tbl{width:100%;border-collapse:collapse;font-size:.875rem}.tbl th,.tbl td{text-align:left;vertical-align:top;padding:10px 12px;border-bottom:1px solid var(--line)}.tbl thead th{font-size:.75rem;font-weight:600;color:var(--ink-2);background:var(--sunk);white-space:nowrap}.tbl tbody tr:last-child>*{border-bottom:0}.tbl tbody th{font-weight:500}.tbl .num{text-align:right;white-space:nowrap}.tbl code{font-size:.8125rem;overflow-wrap:anywhere}.culprits tbody th{min-width:210px}.culprits .paths{min-width:300px}.culprits .share{width:120px}.sh{display:inline-block;width:48px;height:6px;margin-right:8px;vertical-align:2px;background:var(--sunk);border-radius:2px;overflow:hidden}.sh span{display:block;height:100%;width:var(--w);min-width:2px;background:var(--ink-2)}.blocking tbody th code{white-space:nowrap}.blocking td:nth-child(2){white-space:nowrap}.via{display:block;margin:2px 0 0 22px;font-size:.75rem;color:var(--ink-3);font-weight:400}.nw{white-space:nowrap}.owner{font-family:var(--mono);font-size:.75rem;color:var(--ink-2)}.site{display:grid;gap:2px;padding:2px 0 6px}.site+.site{border-top:1px dashed var(--line);padding-top:6px}.site .p{color:var(--ink)}.site .s{color:var(--ink-2)}.site .n{color:var(--ink-3);font-size:.75rem}.site .ex{font-family:var(--mono)}details>summary{cursor:pointer;color:var(--ink-2);font-size:.8125rem;min-height:44px;display:flex;align-items:center;gap:6px;width:fit-content}details>summary:before{content:"";width:0;height:0;border-left:5px solid currentColor;border-top:4px solid transparent;border-bottom:4px solid transparent;transition:transform .15s ease-out}details[open]>summary:before{transform:rotate(90deg)}details>summary::-webkit-details-marker{display:none}details>summary{list-style:none}details>summary:hover{color:var(--ink)}button.hl{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:4px 8px 4px 0;margin:-12px 0 -8px;border:0;background:none;font:inherit;font-weight:600;color:var(--ink);text-align:left;cursor:pointer;border-radius:4px}button.hl:hover span:last-child{text-decoration:underline;text-underline-offset:3px}button.hl[aria-pressed=true]{background:var(--mark);padding-left:6px;margin-left:-6px}.sw{display:inline-block;flex:none;width:12px;height:12px;border-radius:3px;background:var(--sw-fill);border:2px solid var(--sw)}.flame-tools{display:flex;flex-wrap:wrap;align-items:end;gap:10px 14px;margin-bottom:10px}.search{display:grid;gap:4px;font-size:.75rem;color:var(--ink-2);flex:0 1 340px}.search input{font:400 .875rem var(--mono);min-height:44px;padding:8px 10px;border:1px solid var(--line-2);border-radius:var(--r);background:var(--surface);color:var(--ink);width:100%}.search input::placeholder{color:#6b7380}.search input:focus-visible{outline-offset:0;border-color:var(--focus)}.btn{font:500 .875rem var(--sans);min-height:44px;padding:8px 14px;border-radius:var(--r);border:1px solid var(--line-2);background:var(--surface);color:var(--ink);cursor:pointer;transition:background-color .15s ease-out,border-color .15s ease-out}.btn:hover:not(:disabled){background:var(--sunk);border-color:#a9b1bc}.btn:disabled{color:#8a929d;cursor:default;background:var(--bg)}.flame-match{font-size:.8125rem;color:var(--ink-2);flex:1 1 200px;padding-bottom:10px}.legend{display:flex;flex-wrap:wrap;gap:6px 18px;list-style:none;margin:0 0 12px;padding:0;font-size:.8125rem;color:var(--ink-2)}.legend li{display:inline-flex;align-items:center;gap:7px}.flame-box{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:8px;overflow-x:auto;overflow-y:hidden}.flame-svg{display:block;max-width:none;font-family:var(--mono);font-size:12px}.flame-svg .fr{cursor:pointer}.flame-svg .fr rect{stroke-width:1;transition:opacity .15s ease-out}.flame-svg .fr:hover rect{stroke-width:2}.flame-svg .fr:focus{outline:none}.flame-svg .fr:focus-visible rect{stroke:var(--focus);stroke-width:3}.flame-svg .anc rect{opacity:.55}.flame-svg.searching .fr:not(.m) rect{opacity:.25}.flame-svg.searching .fr:not(.m) text{opacity:.45}.flame-svg .fr.m rect{stroke:#8a5a00;stroke-width:2}.flame-svg text{pointer-events:none}.flame-detail{margin-top:10px!important;min-height:1.55em;font-family:var(--mono);font-size:.8125rem;color:var(--ink-2);overflow-wrap:anywhere}.tl-box{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:12px 8px 4px}.tl-svg{display:block;width:100%;height:auto;font-family:var(--mono);font-size:12px}.tl-svg .ax{fill:var(--ink-3)}.tl-svg .grid{stroke:var(--line);stroke-width:1}.tl-svg .base{stroke:var(--line-2);stroke-width:1}.tl-svg .tb:hover rect{opacity:.8}.tl-detail{min-height:1.55em;margin:8px 0 4px!important;font-family:var(--mono);font-size:.8125rem;color:var(--ink-2)}.tl-table{margin-top:4px}.tl-table .tbl-wrap{margin-top:8px;max-width:640px}.hbars{list-style:none;margin:0;padding:0;display:grid;gap:6px;font-size:.875rem}.hbars li{display:grid;grid-template-columns:minmax(96px,9rem) 1fr 3.5rem;align-items:center;gap:10px}.hbars .l{overflow-wrap:anywhere}.hbars .b{height:8px;background:var(--sunk);border-radius:2px;overflow:hidden}.hbars .b span{display:block;height:100%;width:var(--w);min-width:2px;background:var(--ink-2);border-radius:2px}.hbars .v{text-align:right;color:var(--ink-2)}.r-split .r-sec>h3:first-of-type{margin-top:0}.r-notes{background:var(--warn-bg);border:1px solid var(--warn-line);border-radius:var(--r);padding:18px 20px;display:grid;gap:8px}.r-notes h2{font-size:1rem}.r-notes p{max-width:64ch;font-size:.9375rem}.warn{margin:0;padding-left:18px;font-size:.875rem}.warn .num{font-weight:600}pre.log{margin:8px 0 0;padding:12px;background:var(--surface);border:1px solid var(--line);border-radius:var(--r);overflow-x:auto;font-size:.75rem;line-height:1.6}.r-empty{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:24px;display:grid;gap:10px}.r-foot{border-top:1px solid var(--line);padding-top:16px;color:var(--ink-3);font-size:.8125rem;max-width:62ch}@media(max-width:900px){.r-split{grid-template-columns:minmax(0,1fr);gap:0}}@media(max-width:640px){.sl-report{padding:20px 14px 36px}.sl-report h1,.sl-report .r-title{font-size:1.4rem}.v-name{font-size:1.3rem}.r-verdict{padding:18px 16px}.r-meta{gap:8px 20px}.culprits tbody th{min-width:170px}.culprits .paths{min-width:240px}}@media(prefers-reduced-motion:reduce){*,*:before,*:after{transition:none!important;scroll-behavior:auto!important}}@media print{body.sl-standalone{background:#fff}.flame-tools,.flame-detail,.tl-detail,.sl-skip{display:none}.r-sec,.r-verdict{break-inside:avoid}}';
var FONT_CSS = '@font-face{font-family:"IBM Plex Sans";font-style:normal;font-weight:400 600;font-display:swap;src:url(data:font/woff2;base64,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) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}@font-face{font-family:"IBM Plex Mono";font-style:normal;font-weight:400;font-display:swap;src:url(data:font/woff2;base64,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) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}@font-face{font-family:"IBM Plex Mono";font-style:normal;font-weight:600;font-display:swap;src:url(data:font/woff2;base64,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) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}';

// src/core/render/html.ts
function renderHtml(a, o = {}) {
  const title = o.title ?? "PHP-FPM slowlog report";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="slowlog-lens ${esc(a.tool.version)}">
<title>${esc(title)}</title>
<style>${FONT_CSS}${REPORT_CSS}</style>
</head>
<body class="sl-standalone">
<a class="sl-skip" href="#sl-culprits">Skip to culprits</a>
<main class="sl-report">
${renderReportBody(a, { ...o, title })}
</main>
<script>${CLIENT_JS}</script>
</body>
</html>
`;
}
function renderReportBody(a, o = {}) {
  const top = o.top ?? 12;
  const t = a.totals;
  const ranked = a.culprits.map((c) => c.id);
  const color = ownerColors(ranked);
  const swatch = (id) => {
    const c = color(id);
    return `<span class="sw" style="--sw:${c.stroke};--sw-fill:${c.fill}" aria-hidden="true"></span>`;
  };
  const h = [];
  h.push(`<header class="r-head">
${o.embedded ? `<h2 class="r-title">${esc(o.title ?? "PHP-FPM slowlog report")}</h2>` : `<h1>${esc(o.title ?? "PHP-FPM slowlog report")}</h1>`}
${o.note ? `<p class="r-note">${esc(o.note)}</p>` : ""}
<dl class="r-meta">
${meta("Slow requests", fmtInt(t.entries))}
${meta("Window", esc(rangeText(a)))}
${meta("Pools", esc(a.pools.map((p) => p.key).join(", ") || "none"))}
${meta("Worker PIDs", fmtInt(t.pids))}
${meta("Sources", esc(a.sources.map((s) => s.name).join(", ")))}
</dl>
</header>`);
  if (t.entries === 0) {
    h.push(`<section class="r-empty"><h2>No slowlog entries found</h2><p>Read ${fmtInt(t.lines)} lines without finding a header like <code>[16-Dec-2026 10:15:32]  [pool www] pid 12345</code>. Check that the file is the pool's <code>slowlog</code> path and that <code>request_slowlog_timeout</code> is set.</p>${warningsBlock(a)}</section>`);
    return h.join("\n");
  }
  const lead = a.culprits[0];
  const site = lead.sites[0];
  h.push(`<section class="r-verdict" aria-labelledby="sl-verdict-h">
<h2 id="sl-verdict-h">Likely culprit</h2>
<p class="v-name">${swatch(lead.id)}<span>${esc(culpritName(lead))}</span><span class="v-share">${pct(lead.share)}<span class="v-of"> of slow requests</span></span></p>
<p class="v-text">${esc(verdictDetail(a))}</p>
${site ? `<p class="v-path"><code>${esc(site.path)}</code>${site.site ? ` <span class="v-site">at <code>${esc(site.site)}</code></span>` : ""}</p>` : ""}
${shareStrip(a, color)}
</section>`);
  h.push(`<section id="sl-culprits" class="r-sec" aria-labelledby="sl-culprits-h">
<div class="sec-head"><h2 id="sl-culprits-h">Culprits</h2><p>The first plugin, theme, mu-plugin or drop-in on each request's blocking path, reading from the blocking call outwards. WooCommerce is looked through to the extension or theme that called it.</p></div>
<div class="tbl-wrap"><table class="tbl culprits">
<thead><tr><th scope="col">Culprit</th><th scope="col" class="num">Requests</th><th scope="col" class="num">Share</th><th scope="col">Waiting on</th><th scope="col">Call path in culprit code</th><th scope="col">Entry points</th></tr></thead>
<tbody>
${a.culprits.slice(0, top).map((c) => `<tr data-owner="${esc(c.id)}">
<th scope="row"><button type="button" class="hl" data-owner="${esc(c.id)}" aria-pressed="false" title="Highlight in the flame graph">${swatch(c.id)}<span>${esc(culpritName(c))}</span></button>${c.via.length ? `<span class="via">via ${esc(c.via.map((v) => v.key).join(", "))}</span>` : ""}</th>
<td class="num">${fmtInt(c.count)}</td>
<td class="num share"><span class="sh" aria-hidden="true"><span style="--w:${(c.share * 100).toFixed(1)}%"></span></span>${pct(c.share)}</td>
<td>${esc(waitMix(c.waits, c.count, 2))}</td>
<td class="paths">${c.sites.slice(0, 1).map(siteHtml).join("")}${c.sites.length > 1 ? `<details><summary>${c.sites.length - 1} more path${c.sites.length > 2 ? "s" : ""}</summary>${c.sites.slice(1).map(siteHtml).join("")}</details>` : ""}</td>
<td>${c.requestKinds.slice(0, 3).map((k) => `<span class="nw">${esc(`${k.key} ${pct(k.count / c.count, 0)}`)}</span>`).join(", ")}</td>
</tr>`).join("\n")}
</tbody></table></div>
${a.culprits.length > top ? `<p class="more">${a.culprits.length - top} more culprits in the JSON output.</p>` : ""}
</section>`);
  const tree = buildFlameTree(a.folded);
  const width = 1200;
  const rects = layoutFlame(tree, { width });
  h.push(`<section id="sl-flame" class="r-sec" aria-labelledby="sl-flame-h">
<div class="sec-head"><h2 id="sl-flame-h">Flame graph</h2><p>One sample per slow request, captured when <code>request_slowlog_timeout</code> fired. The outermost frame is on top and the blocking call at the bottom of each tower; width is the share of slow requests. Colour shows who owns the code in each frame.</p></div>
<div class="flame-tools">
<label class="search"><span>Search frames</span><input type="search" class="flame-search" placeholder="function or plugin, e.g. curl_exec" autocomplete="off" spellcheck="false"></label>
<button type="button" class="btn flame-reset" disabled>Reset zoom</button>
<p class="flame-match" aria-live="polite"></p>
</div>
${legend(a, color)}
<div class="flame-box" data-total="${tree.value}">
${flameSvg(rects, { width, total: tree.value, color })}
</div>
<p class="flame-detail" aria-live="polite">Hover or focus a frame for details. Click or press Enter to zoom; Escape zooms out. Arrow keys move between frames.</p>
<script type="application/json" class="flame-data">${jsonForScript({ tree: packTree(tree), owners: ranked })}</script>
</section>`);
  h.push(`<section id="sl-timeline" class="r-sec" aria-labelledby="sl-timeline-h">
<div class="sec-head"><h2 id="sl-timeline-h">Slow requests over time</h2><p>${a.timeline.bucketMinutes === 1 ? "Per minute" : `Per ${a.timeline.bucketMinutes} minutes`}, stacked by culprit, in the server's local time as written in the log.</p></div>
${legend(a, color, false)}
<div class="tl-box">${timelineSvg(a.timeline, color, 1200)}</div>
<p class="tl-detail" aria-live="polite"></p>
${busiest(a)}
<script type="application/json" class="timeline-data">${jsonForScript({ timeline: a.timeline, owners: ranked, names: Object.fromEntries(a.culprits.map((c) => [c.id, culpritName(c)])) })}</script>
</section>`);
  h.push(`<div class="r-split">
<section class="r-sec" aria-labelledby="sl-block-h">
<div class="sec-head"><h2 id="sl-block-h">Blocking calls</h2><p>The innermost frame of each sample: what PHP was inside when the timeout fired.</p></div>
<div class="tbl-wrap"><table class="tbl blocking">
<thead><tr><th scope="col">Function</th><th scope="col">Waiting on</th><th scope="col" class="num">Requests</th><th scope="col">Top call site</th></tr></thead>
<tbody>
${a.blocking.slice(0, top).map((b) => `<tr><th scope="row"><code>${esc(b.fn)}()</code></th><td>${esc(waitLabel(b.wait))}</td><td class="num">${fmtInt(b.count)}</td><td>${b.sites[0] ? `${b.sites[0].owner === "core" ? "" : `<span class="owner">${esc(b.sites[0].owner)}</span> `}<code>${esc(b.sites[0].site)}</code>` : ""}</td></tr>`).join("\n")}
</tbody></table></div>
</section>
<section class="r-sec" aria-labelledby="sl-mix-h">
<div class="sec-head"><h2 id="sl-mix-h">Mix</h2><p>Share of slow requests.</p></div>
${bars("Waiting on", a.waits.map((w) => ({ label: WAIT_LABEL[w.key] ?? w.key, count: w.count })), t.entries)}
${bars("Entry point", a.requestKinds.map((w) => ({ label: w.key, count: w.count })), t.entries)}
${bars("Pool", a.pools.map((w) => ({ label: w.key, count: w.count })), t.entries)}
</section>
</div>`);
  const trunc = truncationNote(a);
  if (trunc || t.warnings) {
    h.push(`<section class="r-sec r-notes" aria-labelledby="sl-notes-h"><h2 id="sl-notes-h">Input notes</h2>${trunc ? `<p>${esc(trunc)}</p>` : ""}${warningsBlock(a)}</section>`);
  }
  h.push(`<footer class="r-foot"><p>Generated by <a href="https://github.com/iammehedi1/slowlog-lens">slowlog-lens</a> ${esc(a.tool.version)} from ${fmtInt(t.lines)} lines. A slowlog entry is a single stack sample per slow request, not a full profile: it shows where each request was at the moment it crossed the timeout. Function names have no class prefix because PHP-FPM does not log one; times are the server's local time.</p></footer>`);
  return h.join("\n");
}
function verdictDetail(a) {
  const c = a.culprits[0];
  const parts = [`${c.count} of ${a.totals.entries} slow requests, waiting on ${waitMix(c.waits, c.count, 3)}.`];
  parts.push(`Entry points: ${c.requestKinds.slice(0, 3).map((k) => `${k.key} ${pct(k.count / c.count, 0)}`).join(", ")}.`);
  if (c.via[0]) parts.push(`Reached through ${c.via[0].key}.`);
  const sameDay = c.first.slice(0, 10) === c.last.slice(0, 10);
  parts.push(c.first.slice(0, 16) === c.last.slice(0, 16) ? `Seen at ${fmtTime(c.first)}.` : `Seen from ${fmtTime(c.first)} to ${sameDay ? c.last.slice(11, 16) : fmtTime(c.last)}.`);
  const second = a.culprits[1];
  if (second) parts.push(`Next: ${culpritName(second)} at ${pct(second.share)}.`);
  return parts.join(" ");
}
function busiest(a) {
  const tl = a.timeline;
  const names = new Map(a.culprits.map((c) => [c.id, culpritName(c)]));
  const rows = tl.buckets.map((b, i) => {
    let total = 0, best = "", bestN = 0;
    for (const s of tl.byCulprit) {
      const v = s.counts[i] ?? 0;
      total += v;
      if (v > bestN) [best, bestN] = [s.key, v];
    }
    return { b, total, best, bestN };
  }).filter((r) => r.total > 0).sort((x, y) => y.total - x.total || x.b.localeCompare(y.b)).slice(0, 10);
  const unit = tl.bucketMinutes === 1 ? "minutes" : `${tl.bucketMinutes}-minute buckets`;
  return `<details class="tl-table"><summary>Busiest ${rows.length} ${unit} as a table</summary><div class="tbl-wrap"><table class="tbl">
<thead><tr><th scope="col">Starting</th><th scope="col" class="num">Slow requests</th><th scope="col">Largest culprit</th></tr></thead>
<tbody>${rows.map((r) => `<tr><th scope="row"><code>${esc(fmtTime(r.b))}</code></th><td class="num">${r.total}</td><td>${esc(r.best === "other" ? "Other" : names.get(r.best) ?? r.best)} (${r.bestN})</td></tr>`).join("")}</tbody></table></div></details>`;
}
function meta(k, v) {
  return `<div><dt>${k}</dt><dd>${v}</dd></div>`;
}
function siteHtml(s) {
  return `<div class="site"><code class="p">${esc(s.path)}</code>${s.site ? `<code class="s">${esc(s.site)}</code>` : ""}<span class="n">${fmtInt(s.count)} req, e.g. <span class="ex">${esc(s.example)}</span></span></div>`;
}
function shareStrip(a, color) {
  const shown = a.culprits.filter((_, i) => i < SLOTS.length);
  const rest = a.culprits.slice(SLOTS.length).reduce((n, c) => n + c.count, 0);
  const segs = shown.map((c) => ({ id: c.id, name: culpritName(c), count: c.count, fill: color(c.id).stroke === "#b4bbc5" ? NEUTRAL2.core : color(c.id).stroke }));
  if (rest) segs.push({ id: "rest", name: "Other", count: rest, fill: NEUTRAL2.other });
  const total = a.totals.entries;
  return `<div class="strip" role="img" aria-label="${esc(segs.map((s) => `${s.name} ${pct(s.count / total)}`).join(", "))}">${segs.map((s) => `<span style="flex:${s.count} 1 0;--c:${s.fill}" title="${esc(`${s.name}: ${s.count} (${pct(s.count / total)})`)}"></span>`).join("")}</div>`;
}
function legend(a, color, frames = true) {
  const items = [];
  for (const c of a.culprits) {
    const col = color(c.id);
    if (!SLOTS.includes(col.stroke)) continue;
    items.push(`<li><span class="sw" style="--sw:${col.stroke};--sw-fill:${col.fill}" aria-hidden="true"></span>${esc(culpritName(c))}</li>`);
  }
  if (frames) {
    items.push(`<li><span class="sw" style="--sw:#b4bbc5;--sw-fill:${NEUTRAL2.core}" aria-hidden="true"></span>WordPress core</li>`);
    items.push(`<li><span class="sw" style="--sw:#bfb29b;--sw-fill:${NEUTRAL2.php}" aria-hidden="true"></span>PHP internal call</li>`);
    items.push(`<li><span class="sw" style="--sw:#9aa2ad;--sw-fill:${NEUTRAL2.other}" aria-hidden="true"></span>Other third-party code</li>`);
  } else {
    items.push(`<li><span class="sw" style="--sw:#9aa3ae;--sw-fill:#9aa3ae" aria-hidden="true"></span>Core and other culprits</li>`);
  }
  return `<ul class="legend" aria-label="${frames ? "Frame colours" : "Series colours"}">${items.join("")}</ul>`;
}
function bars(title, rows, total) {
  return `<h3>${esc(title)}</h3><ul class="hbars">${rows.map((r) => `<li><span class="l">${esc(r.label)}</span><span class="b"><span style="--w:${(r.count / total * 100).toFixed(1)}%"></span></span><span class="v">${pct(r.count / total)}</span></li>`).join("")}</ul>`;
}
function warningsBlock(a) {
  if (!a.totals.warnings) return "";
  const label = {
    "orphan-line": "frame lines before any header (file rotated or cut mid-entry)",
    "unknown-line": "lines that are not part of the slowlog format",
    "empty-entry": "headers with no frames (trace failed or file cut)",
    "bad-timestamp": "headers with an unreadable timestamp"
  };
  return `<p>${fmtInt(a.totals.warnings)} line${a.totals.warnings === 1 ? "" : "s"} skipped:</p><ul class="warn">${a.warnings.byCode.map((w) => `<li><span class="num">${fmtInt(w.count)}</span> ${esc(label[w.key] ?? w.key)}</li>`).join("")}</ul>
<details><summary>First ${a.warnings.samples.length} skipped lines</summary><pre class="log">${a.warnings.samples.map((w) => esc(`${w.source}:${w.line}  ${w.text}`)).join("\n")}</pre></details>`;
}
function jsonForScript(v) {
  return JSON.stringify(v).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
function fmtInt(n) {
  return n.toLocaleString("en-US");
}

// src/core/render/markdown.ts
function renderMarkdown(a, o = {}) {
  const top = o.top ?? 10;
  const t = a.totals;
  const cell = (s) => s.replace(/\|/g, "\\|");
  const code = (s) => s ? `\`${s.replace(/`/g, "'")}\`` : "";
  const out = [`# ${o.title ?? "PHP-FPM slowlog report"}`, ""];
  out.push(`${t.entries} slow requests, ${rangeText(a)}, ${a.pools.length} pool${a.pools.length === 1 ? "" : "s"} (${a.pools.map((p) => p.key).join(", ")}), ${t.pids} PIDs. Generated by slowlog-lens ${a.tool.version}.`, "");
  if (!t.entries) {
    out.push("No slowlog entries found.", "");
    if (t.warnings) {
      out.push(`${t.warnings} input lines skipped (${a.warnings.byCode.map((w) => `${w.key}: ${w.count}`).join(", ")}).`, "");
    }
    return out.join("\n");
  }
  out.push(`**Verdict:** ${headline(a)}`, "");
  out.push("## Likely culprits", "", "First third-party code on the blocking path of each slow request.", "");
  out.push("| Culprit | Requests | Share | Waiting on | Top call path | Call site |", "|---|--:|--:|---|---|---|");
  for (const c of a.culprits.slice(0, top)) {
    const s = c.sites[0];
    out.push(`| ${cell(culpritName(c))}${c.via[0] ? ` via ${cell(c.via[0].key)}` : ""} | ${c.count} | ${pct(c.share)} | ${waitMix(c.waits, c.count)} | ${s ? cell(code(s.path)) : ""} | ${s ? cell(code(s.site)) : ""} |`);
  }
  out.push("", "## Blocking calls", "", "Innermost frame when `request_slowlog_timeout` fired.", "");
  out.push("| Function | Waiting on | Requests | Share | Top call site |", "|---|---|--:|--:|---|");
  for (const b of a.blocking.slice(0, top)) {
    const s = b.sites[0];
    out.push(`| ${cell(code(b.fn + "()"))} | ${waitLabel(b.wait)} | ${b.count} | ${pct(b.share)} | ${s ? `${s.owner === "core" ? "" : cell(s.owner) + " "}${cell(code(s.site))}` : ""} |`);
  }
  out.push("", "## Mix", "");
  out.push(`- Waiting on: ${a.waits.map((w) => `${waitLabel(w.key)} ${pct(w.count / t.entries)}`).join(", ")}`);
  out.push(`- Entry points: ${a.requestKinds.map((w) => `${w.key} ${pct(w.count / t.entries)}`).join(", ")}`);
  out.push(`- Pools: ${a.pools.map((w) => `${w.key} ${w.count}`).join(", ")}`);
  const note = truncationNote(a);
  if (note) out.push("", `> ${note}`);
  if (t.warnings) {
    out.push("", `${t.warnings} input lines skipped (${a.warnings.byCode.map((w) => `${w.key}: ${w.count}`).join(", ")}).`);
  }
  out.push("");
  return out.join("\n");
}

// src/core/render/text.ts
function renderText(a, o = {}) {
  const top = o.top ?? 10;
  const width = Math.max(o.width ?? 120, 80);
  const b = (s) => o.color ? `\x1B[1m${s}\x1B[22m` : s;
  const dim = (s) => o.color ? `\x1B[2m${s}\x1B[22m` : s;
  const out = [];
  const t = a.totals;
  out.push(b(`slowlog-lens ${a.tool.version}`) + dim(` | ${t.entries} slow requests | ${rangeText(a)} | ${a.pools.length} pool${a.pools.length === 1 ? "" : "s"}, ${t.pids} PIDs`));
  if (t.entries === 0) {
    out.push("", "No slowlog entries found.");
    if (t.warnings) out.push(`${t.warnings} lines did not match the slowlog format.`);
    return out.join("\n") + "\n";
  }
  out.push("", wrap(headline(a), width).join("\n"));
  out.push("", b("Likely culprits") + dim("  (first third-party code on the blocking path)"));
  const culpritRows = table(
    ["culprit", "requests", "share", "waiting on"],
    a.culprits.slice(0, top).map((c) => [culpritName(c) + (c.via[0] ? ` via ${c.via[0].key}` : ""), String(c.count), pct(c.share), waitMix(c.waits, c.count, 2)]),
    [false, true, true, false],
    width
  );
  out.push(culpritRows[0]);
  a.culprits.slice(0, top).forEach((c, i) => {
    out.push(culpritRows[i + 1]);
    const s = c.sites[0];
    if (s) out.push(dim(clip2(`    ${s.path}${s.site ? `  ${s.site}` : ""}`, width)));
  });
  out.push("", b("Blocking calls") + dim("  (innermost frame when the slowlog timeout fired)"));
  out.push(...table(
    ["function", "waiting on", "requests", "share", "top call site"],
    a.blocking.slice(0, top).map((x) => [
      `${x.fn}()`,
      waitLabel(x.wait),
      String(x.count),
      pct(x.share),
      x.sites[0] ? `${x.sites[0].owner === "core" ? "" : `${x.sites[0].owner} `}${x.sites[0].site}` : ""
    ]),
    [false, false, true, true, false],
    width
  ));
  const mix = (label, rows, fmt = (k) => k) => `${b(label.padEnd(14))}${rows.map((r) => `${fmt(r.key)} ${pct(r.count / t.entries, 0)}`).join(dim(" | "))}`;
  out.push("", mix("Waiting on", a.waits, waitLabel), mix("Entry points", a.requestKinds), mix("Pools", a.pools));
  const note = truncationNote(a);
  if (note) out.push("", ...wrap(`Note: ${note}`, width));
  if (t.warnings) {
    out.push("", `${t.warnings} line${t.warnings === 1 ? "" : "s"} skipped: ${a.warnings.byCode.map((w) => `${w.key} ${w.count}`).join(", ")}`);
    for (const w of a.warnings.samples.slice(0, 3)) out.push(dim(`  ${w.source}:${w.line} ${w.code}: ${w.text.slice(0, safeEnd(w.text, Math.min(w.text.length, width - 30)))}`));
  }
  return out.join("\n") + "\n";
}
function table(head, rows, right, width) {
  const all = [head, ...rows];
  const w = head.map((_, i) => Math.max(...all.map((r) => (r[i] ?? "").length)));
  const fixed = w.slice(0, -1).reduce((n, x) => n + x + 2, 0);
  w[w.length - 1] = Math.max(20, Math.min(w[w.length - 1], width - fixed));
  return all.map((r, ri) => r.map((cell, i) => {
    const s = cell.length > w[i] ? middle(cell, w[i]) : cell;
    const padded = right[i] ? s.padStart(w[i]) : s.padEnd(w[i]);
    return ri === 0 ? padded.toUpperCase() : padded;
  }).join("  ").trimEnd());
}
function wrap(text, width) {
  const lines = [];
  let cur = "";
  for (const word of text.split(" ")) {
    if (cur && cur.length + word.length + 1 > width) {
      lines.push(cur);
      cur = word;
    } else cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) lines.push(cur);
  return lines;
}
function middle(s, max) {
  if (s.length <= max) return s;
  const keep = max - 3;
  const firstEnd = safeEnd(s, Math.ceil(keep / 2));
  const lastStart = safeStart(s, s.length - Math.floor(keep / 2));
  return s.slice(0, firstEnd) + "..." + s.slice(lastStart);
}
function safeEnd(s, end) {
  const code = s.charCodeAt(end - 1);
  return code >= 55296 && code <= 56319 ? end - 1 : end;
}
function safeStart(s, start) {
  const code = s.charCodeAt(start);
  return code >= 56320 && code <= 57343 ? start + 1 : start;
}
function clip2(s, width) {
  return s.length > width ? middle(s, width) : s;
}

// src/node/read.ts
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { createGunzip } from "node:zlib";
async function feedSource(path, parser, name = path, input) {
  const src = input ?? (path === "-" ? process.stdin : createReadStream(path, { highWaterMark: 1 << 20 }));
  const it = src[Symbol.asyncIterator]();
  const headChunks = [];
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
  const head = headChunks.length === 0 ? void 0 : headChunks.length === 1 ? headChunks[0] : Buffer.concat(headChunks);
  const raw = Readable.from((async function* () {
    if (head) yield head;
    for (let r = await it.next(); !r.done; r = await it.next()) {
      bytes += r.value.length;
      yield r.value;
    }
  })());
  const gz = head !== void 0 && head.length >= 2 && head[0] === 31 && head[1] === 139;
  const stream = gz ? raw.pipe(createGunzip()) : raw;
  if (gz) raw.on("error", (e) => stream.destroy(e));
  const before = parser.lines;
  parser.begin(name);
  const decoder = new TextDecoder("utf-8");
  const splitter = new LineSplitter((l) => parser.push(l));
  for await (const chunk of stream) splitter.write(decoder.decode(chunk, { stream: true }));
  splitter.write(decoder.decode());
  splitter.end();
  parser.end();
  return { lines: parser.lines - before, bytes };
}

// src/node/cli.ts
var FORMATS = ["table", "markdown", "json", "folded", "html"];
var EXIT = { ok: 0, input: 1, usage: 2, empty: 3 };
var HELP = `slowlog-lens ${VERSION}
WordPress-aware PHP-FPM slowlog analyzer. Reads slowlogs (plain or gzip),
attributes every slow request to the plugin, theme or core code on its
blocking path, and classifies what it was waiting on.

Usage
  slowlog-lens [options] <slowlog>...      use - for stdin; .gz is detected

Output
  -f, --format <fmt>     table (default), markdown, json, folded, html
  -o, --output <file>    write to a file; format follows the extension
                         (.html .md .json .folded) unless --format is set
      --top <n>          rows per table (default 10)
      --title <text>     title for html and markdown reports
      --no-color         plain terminal output (NO_COLOR is honoured too)

Attribution
      --pool <name>      only entries from this pool (repeatable)
      --platform <id>    look through this platform to the code calling it
                         (default plugin:woocommerce; "none" disables)
      --passthrough <id> skip wrapper code when attributing (repeatable;
                         default drop-in:db.php, plugin:query-monitor,
                         plugin:debug-bar)

  -h, --help             show this help
  -v, --version          print the version

Exit codes
  0 report written   1 unreadable input or unwritable output
  2 bad arguments    3 input read but no slowlog entries found

Examples
  slowlog-lens /var/log/php-fpm/www-slow.log
  slowlog-lens www-slow.log.1.gz www-slow.log -o report.html
  slowlog-lens -f folded www-slow.log | flamegraph.pl > flame.svg
  slowlog-lens -f json www-slow.log | jq '.culprits[0]'
`;
async function main(argv, io = { stdout: process.stdout, stderr: process.stderr }) {
  let args;
  try {
    args = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        format: { type: "string", short: "f" },
        output: { type: "string", short: "o" },
        top: { type: "string", default: "10" },
        title: { type: "string" },
        pool: { type: "string", multiple: true },
        platform: { type: "string", multiple: true },
        passthrough: { type: "string", multiple: true },
        "no-color": { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false }
      }
    });
  } catch (e) {
    io.stderr.write(`slowlog-lens: ${e.message}
Try: slowlog-lens --help
`);
    return EXIT.usage;
  }
  const v = args.values;
  if (v.help) return io.stdout.write(HELP), EXIT.ok;
  if (v.version) return io.stdout.write(`${VERSION}
`), EXIT.ok;
  if (args.positionals.length === 0) {
    io.stderr.write("slowlog-lens: no input files. Pass one or more slowlogs, or - for stdin.\nTry: slowlog-lens --help\n");
    return EXIT.usage;
  }
  const format = v.format ?? formatFromExt(v.output) ?? "table";
  if (!FORMATS.includes(format)) {
    io.stderr.write(`slowlog-lens: unknown format "${v.format}". Use one of: ${FORMATS.join(", ")}
`);
    return EXIT.usage;
  }
  const top = Number(v.top);
  if (!Number.isInteger(top) || top < 1) {
    io.stderr.write(`slowlog-lens: --top must be a positive integer, got "${v.top}"
`);
    return EXIT.usage;
  }
  const platforms = v.platform?.includes("none") ? /* @__PURE__ */ new Set() : new Set(v.platform ?? DEFAULT_ATTRIBUTION.platforms);
  const passthrough = /* @__PURE__ */ new Set([...DEFAULT_ATTRIBUTION.passthrough, ...v.passthrough ?? []]);
  const analyzer = new Analyzer({
    version: VERSION,
    attribution: { platforms, passthrough },
    ...v.pool ? { pools: new Set(v.pool) } : {}
  });
  const parser = new SlowlogParser(analyzer);
  const names = uniqueNames(args.positionals);
  for (const [i, path] of args.positionals.entries()) {
    try {
      const { lines } = await feedSource(path, parser, names[i]);
      analyzer.source(names[i], lines);
    } catch (e) {
      const err = e;
      const why = err.code === "ENOENT" ? "no such file" : err.code === "Z_DATA_ERROR" ? "corrupt gzip data" : err.message;
      io.stderr.write(`slowlog-lens: ${path}: ${why}
`);
      return EXIT.input;
    }
  }
  const a = analyzer.result();
  const color = !v["no-color"] && !process.env["NO_COLOR"] && !v.output && Boolean(io.stdout.isTTY);
  const out = render(a, format, { top, color, title: v.title, width: io.stdout.columns });
  if (v.output) {
    try {
      writeFileSync(v.output, out);
    } catch (e) {
      const err = e;
      const why = err.code === "ENOENT" ? "no such directory" : err.code === "EACCES" ? "permission denied" : err.code === "EISDIR" ? "is a directory" : err.message;
      io.stderr.write(`slowlog-lens: ${v.output}: ${why}
`);
      return EXIT.input;
    }
    io.stderr.write(`slowlog-lens: wrote ${v.output} (${format}, ${a.totals.entries} entries)
`);
  } else io.stdout.write(out);
  if (a.totals.entries === 0) {
    io.stderr.write(`slowlog-lens: read ${a.totals.lines} lines but found no slowlog entries. Is this a PHP-FPM slowlog (request_slowlog_timeout)?
`);
    return EXIT.empty;
  }
  return EXIT.ok;
}
function render(a, f, o) {
  switch (f) {
    case "json":
      return JSON.stringify(a, null, 2) + "\n";
    case "folded":
      return a.folded.map(([s, n]) => `${s} ${n}`).join("\n") + (a.folded.length ? "\n" : "");
    case "markdown":
      return renderMarkdown(a, { top: o.top, ...o.title ? { title: o.title } : {} });
    case "html":
      return renderHtml(a, { top: o.top, ...o.title ? { title: o.title } : {} });
    default:
      return renderText(a, { top: o.top, color: o.color, ...o.width ? { width: o.width } : {} });
  }
}
function formatFromExt(path) {
  if (!path) return void 0;
  return { ".html": "html", ".htm": "html", ".md": "markdown", ".json": "json", ".folded": "folded" }[extname(path).toLowerCase()];
}
function uniqueNames(paths) {
  const base = paths.map((p) => p === "-" ? "stdin" : basename2(p));
  return base.map((b, i) => base.indexOf(b) !== base.lastIndexOf(b) ? paths[i] : b);
}

// src/node/bin.ts
process.stdout.on("error", (e) => {
  if (e.code === "EPIPE") process.exit(0);
  throw e;
});
main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    process.stderr.write(`slowlog-lens: ${e.stack ?? String(e)}
`);
    process.exitCode = 1;
  }
);
