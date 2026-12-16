import type { Entry, Frame } from './parse.ts';

export type ComponentKind =
  | 'core' // wp-includes, wp-admin, WordPress root files
  | 'config' // wp-config.php: bootstrap pass-through, never a culprit
  | 'plugin'
  | 'mu-plugin'
  | 'theme'
  | 'drop-in' // object-cache.php, advanced-cache.php, db.php, ...
  | 'vendor' // Composer packages outside wp-content (Bedrock-style roots)
  | 'php' // PHP internal function (no user code of its own)
  | 'other'; // anything else (custom app code, /usr/share/php, ...)

export interface Component {
  kind: ComponentKind;
  slug: string;
  /** Stable key, "plugin:woocommerce", "core", "drop-in:object-cache.php". */
  id: string;
  /** Path relative to the component root (plugin dir, theme dir, WordPress root). */
  rel?: string;
}

export type WaitClass =
  | 'http' // outbound HTTP: curl, sockets, stream reads inside an HTTP client
  | 'smtp' // mail sent over SMTP from PHPMailer
  | 'db' // MySQL/MariaDB through mysqli or PDO
  | 'cache' // Redis / Memcached object cache round trip
  | 'lock' // session_start / flock waiting on a lock
  | 'sleep' // sleep, usleep, time_nanosleep
  | 'filesystem' // file reads/writes, directory scans, include of files
  | 'image' // GD / Imagick processing
  | 'cpu' // PHP doing work: regex, serialization, hashing, user code
  | 'unknown';

export const WAIT_LABEL: Record<WaitClass, string> = {
  http: 'External HTTP',
  smtp: 'SMTP',
  db: 'Database',
  cache: 'Object cache',
  lock: 'Lock wait',
  sleep: 'Sleep',
  filesystem: 'Filesystem',
  image: 'Image processing',
  cpu: 'PHP CPU',
  unknown: 'Unknown',
};

const CORE_ROOT_FILES = new Set([
  'index.php', 'wp-load.php', 'wp-settings.php', 'wp-blog-header.php', 'wp-cron.php', 'xmlrpc.php',
  'wp-login.php', 'wp-activate.php', 'wp-comments-post.php', 'wp-mail.php', 'wp-signup.php',
  'wp-trackback.php', 'wp-links-opml.php',
]);
const DROP_INS = new Set([
  'object-cache.php', 'advanced-cache.php', 'db.php', 'db-error.php', 'sunrise.php', 'maintenance.php',
  'install.php', 'php-error.php', 'fatal-error-handler.php', 'blog-deleted.php', 'blog-inactive.php', 'blog-suspended.php',
]);
// The segment before plugins/themes is WP_CONTENT_DIR: wp-content, Bedrock "app", or a custom name.
const CONTENT = /\/([^/]+)\/(plugins|mu-plugins|themes)\/([^/]+)(?:\/(.*))?$/;
const VENDOR = /\/vendor\/([^/]+)\/([^/]+)(?:\/(.*))?$/;

const cache = new Map<string, Component>();
const CORE: Component = { kind: 'core', slug: 'core', id: 'core' };
const PHP: Component = { kind: 'php', slug: 'php', id: 'php' };

/** Map a call-site path to the component that owns the code there. */
export function componentOf(file: string | undefined): Component {
  if (file === undefined) return PHP;
  const hit = cache.get(file);
  if (hit) return hit;
  const c = classifyPath(file.replace(/\\/g, '/'));
  if (cache.size > 50_000) cache.clear(); // shortcut: bounded memo, a cleared cache only costs re-classification
  cache.set(file, c);
  return c;
}

function classifyPath(p: string): Component {
  const m = CONTENT.exec(p);
  if (m && m[1] !== 'wp-includes' && m[1] !== 'wp-admin' && !/\/wp-(?:includes|admin)\//.test(p.slice(0, m.index + 1))) {
    const kind = m[2] === 'plugins' ? 'plugin' : m[2] === 'mu-plugins' ? 'mu-plugin' : 'theme';
    // Single-file plugins (plugins/hello.php, mu-plugins/loader.php) use the file name as slug.
    const slug = m[4] === undefined ? m[3]!.replace(/\.php$/, '') : m[3]!;
    return { kind, slug, id: `${kind}:${slug}`, rel: m[4] ?? m[3]! };
  }
  if (/\/wp-(?:includes|admin)\//.test(p)) {
    const i = p.search(/\/wp-(?:includes|admin)\//);
    return { ...CORE, rel: p.slice(i + 1) };
  }
  const base = p.slice(p.lastIndexOf('/') + 1);
  if (base === 'wp-config.php') return { kind: 'config', slug: 'wp-config.php', id: 'config', rel: base };
  if (CORE_ROOT_FILES.has(base)) return { ...CORE, rel: base };
  if (DROP_INS.has(base)) return { kind: 'drop-in', slug: base, id: `drop-in:${base}`, rel: base };
  const v = VENDOR.exec(p);
  if (v) {
    const slug = `${v[1]}/${v[2]}`;
    return { kind: 'vendor', slug, id: `vendor:${slug}`, rel: v[3] ?? '' };
  }
  const slash = p.lastIndexOf('/');
  const dir = slash === -1 ? '' : p.slice(0, slash);
  const short = dir.split('/').slice(-2).join('/') || dir || base;
  return { kind: 'other', slug: short, id: `other:${short}`, rel: base };
}

// ---------------------------------------------------------------------------
// Wait classification of the blocking (innermost) frame

const DB_FNS = new Set([
  'mysqli_query', 'mysqli_real_query', 'mysqli_multi_query', 'mysqli_next_result', 'mysqli_store_result',
  'mysqli_use_result', 'mysqli_stmt_execute', 'mysqli_real_connect', 'mysqli_connect', 'mysqli_ping',
  'mysql_query', 'mysql_connect',
]);
const HTTP_FNS = new Set([
  'curl_exec', 'curl_multi_exec', 'curl_multi_select', 'curl_multi_info_read', 'fsockopen', 'pfsockopen',
  'stream_socket_client', 'stream_select', 'socket_connect', 'socket_read', 'gethostbyname', 'gethostbynamel',
  'dns_get_record', 'checkdnsrr', 'getmxrr',
]);
const STREAM_READ_FNS = new Set([
  'fread', 'fgets', 'fgetc', 'fwrite', 'fputs', 'stream_get_contents', 'stream_get_line', 'feof', 'fflush',
  'file_get_contents', 'fopen', 'file',
]);
const SLEEP_FNS = new Set(['sleep', 'usleep', 'time_nanosleep', 'time_sleep_until']);
const LOCK_FNS = new Set(['session_start', 'flock', 'sem_acquire', 'session_write_close']);
const FS_FNS = new Set([
  'file_get_contents', 'file_put_contents', 'fopen', 'fread', 'fwrite', 'fputs', 'fgets', 'fclose', 'file',
  'readfile', 'copy', 'rename', 'unlink', 'rmdir', 'mkdir', 'touch', 'scandir', 'glob', 'opendir', 'readdir',
  'is_file', 'is_dir', 'file_exists', 'filemtime', 'filesize', 'realpath', 'is_readable', 'is_writable',
  'fflush', 'gzopen', 'gzwrite', 'gzread', 'gzclose', 'md5_file', 'sha1_file', 'hash_file', 'chmod', 'stat',
  'include', 'include_once', 'require', 'require_once', 'addfile', 'addfromstring', 'close', 'extractto',
  'opcache_compile_file', 'tempnam', 'fseek', 'ftruncate', 'parse_ini_file', 'simplexml_load_file',
]);
const IMAGE_FNS = new Set([
  'imagecopyresampled', 'imagecreatefromjpeg', 'imagecreatefrompng', 'imagecreatefromwebp', 'imagejpeg',
  'imagepng', 'imagewebp', 'imageavif', 'imagescale', 'getimagesize', 'exif_read_data', 'readimage',
  'readimageblob', 'writeimage', 'writeimages', 'resizeimage', 'thumbnailimage', 'scaleimage', 'cropimage',
  'stripimage', 'setimagecompressionquality', 'getimageblob', 'compositeimage', 'sharpenimage',
]);
const CPU_FNS = new Set([
  'preg_match', 'preg_match_all', 'preg_replace', 'preg_replace_callback', 'preg_split', 'str_replace',
  'serialize', 'unserialize', 'json_encode', 'json_decode', 'maybe_unserialize', 'array_map', 'usort', 'uasort',
  'array_merge', 'in_array', 'array_search', 'md5', 'sha1', 'hash', 'hash_hmac', 'password_hash',
  'password_verify', 'crypt', 'gzcompress', 'gzdeflate', 'gzencode', 'gzinflate', 'iterator_to_array',
  'mb_convert_encoding', 'htmlspecialchars', 'strtr', 'sprintf', 'implode', 'explode', 'array_filter',
  'array_key_exists', 'array_unique', 'simplexml_load_string', 'loadhtml', 'loadxml', 'savehtml', 'dom_import_simplexml',
]);
// phpredis / Memcached / predis methods: names are ambiguous, so the call site must be a cache client.
const CACHE_FNS = new Set([
  'get', 'set', 'setex', 'mget', 'mset', 'del', 'delete', 'exists', 'incr', 'incrby', 'decr', 'expire',
  'connect', 'pconnect', 'select', 'auth', 'ping', 'hget', 'hset', 'hmget', 'hgetall', 'getmulti', 'setmulti',
  'add', 'replace', 'increment', 'decrement', 'flush', 'flushdb', 'pipeline', 'exec', 'multi', 'evalsha',
  'scan', 'unlink', 'read', 'write', 'fread', 'fwrite', 'stream_socket_client', 'fgets', 'call',
]);
const CACHE_SITE = /(?:\/object-cache\.php$|redis|memcache|predis|relay)/i;
const HTTP_SITE = /(?:\/Requests\/|class-requests\.php|class-wp-http|class-http\.php|guzzlehttp\/|symfony\/http-client|http\.php$)/i;
const SMTP_SITE = /(?:PHPMailer\/|class-phpmailer|class-smtp)/i;
const DB_SITE = /(?:class-wpdb\.php|wp-db\.php|\/db\.php$|ludicrousdb|hyperdb)/i;

/** Classify what the request was waiting on from its innermost frames. */
export function classifyWait(frames: readonly Frame[]): WaitClass {
  const top = frames[0];
  if (!top) return 'unknown';
  const fn = top.fn.toLowerCase();
  const site = top.file ?? '';
  const near = frames.slice(0, 4).map((f) => f.file ?? '').join('\n');

  if (SLEEP_FNS.has(fn)) return 'sleep';
  if (DB_FNS.has(fn)) return 'db';
  if ((fn === 'execute' || fn === 'query' || fn === 'prepare' || fn === 'exec') && (DB_SITE.test(site) || /pdo/i.test(site))) return 'db';
  if (CACHE_FNS.has(fn) && CACHE_SITE.test(site)) return 'cache';
  if (SMTP_SITE.test(near) && (HTTP_FNS.has(fn) || STREAM_READ_FNS.has(fn) || fn === 'mail')) return 'smtp';
  if (fn === 'mail') return 'smtp';
  if (HTTP_FNS.has(fn)) return 'http';
  if (STREAM_READ_FNS.has(fn) && HTTP_SITE.test(near)) return 'http';
  if (LOCK_FNS.has(fn)) return 'lock';
  if (IMAGE_FNS.has(fn)) return 'image';
  if (FS_FNS.has(fn)) return 'filesystem';
  return classifyByName(fn);
}

function classifyByName(fn: string): WaitClass {
  if (CPU_FNS.has(fn) || fn.startsWith('preg_') || fn.startsWith('array_')) return 'cpu';
  if (fn.startsWith('image')) return 'image';
  if (fn.startsWith('mysqli_')) return 'db';
  if (fn.startsWith('curl_')) return 'http';
  // A user-code function on top means PHP was executing it when the timeout fired.
  return 'cpu';
}

// ---------------------------------------------------------------------------
// Request kind (which WordPress entry point)

export type RequestKind =
  | 'front-end' | 'rest-api' | 'admin-ajax' | 'wc-ajax' | 'wp-cron' | 'wp-admin' | 'xmlrpc' | 'login' | 'other';

export function requestKind(e: Entry): RequestKind {
  const script = (e.script ?? '').replace(/\\/g, '/');
  const base = script.slice(script.lastIndexOf('/') + 1);
  if (base === 'admin-ajax.php') return 'admin-ajax';
  if (base === 'wp-cron.php') return 'wp-cron';
  if (base === 'xmlrpc.php') return 'xmlrpc';
  if (base === 'wp-login.php') return 'login';
  if (/\/wp-admin\//.test(script)) return 'wp-admin';
  for (const f of e.frames) {
    if (f.fn === 'rest_api_loaded' || f.fn === 'serve_request') return 'rest-api';
    if (f.fn === 'do_wc_ajax') return 'wc-ajax';
  }
  if (base === 'index.php' || base === '') return 'front-end';
  return 'other';
}

// ---------------------------------------------------------------------------
// Likely culprit

export interface AttributionOptions {
  /** Components that wrap others and should be looked through (db.php drop-ins, profilers). */
  passthrough: ReadonlySet<string>;
  /** Platform plugins (WooCommerce): attribute to the extension that called into them when one exists. */
  platforms: ReadonlySet<string>;
}

export const DEFAULT_ATTRIBUTION: AttributionOptions = {
  passthrough: new Set(['drop-in:db.php', 'plugin:query-monitor', 'plugin:debug-bar']),
  platforms: new Set(['plugin:woocommerce']),
};

export interface Culprit {
  component: Component;
  /** Index of the frame whose call site is in the culprit's code. -1 for core-only stacks. */
  index: number;
  /** The call the culprit made at that site, e.g. "wp_remote_get". */
  call: string;
  /** Function in the culprit's code that made the call (the next frame out), when known. */
  caller?: string;
  /** "includes/class-rates.php:142", relative to the component root. */
  site?: string;
  /**
   * Function that entered the culprit's code: the frame just outside the
   * contiguous run of culprit call sites (often a hook callback).
   */
  entry?: string;
  /** Readable call path inside the culprit: "push_order > send > ... > request -> curl_exec". */
  path: string;
  /** Platform the culprit called through, e.g. "plugin:woocommerce". */
  via?: string;
  /** For core-only stacks: the innermost WordPress hook callback, if any. */
  hookCallback?: string;
}

const NEUTRAL: ReadonlySet<ComponentKind> = new Set(['core', 'config', 'php']);

/**
 * Walk frames from the innermost outwards and return the first third-party
 * component whose code made a call on the blocking path.
 *
 * A frame's file:line is the call site, i.e. code owned by the caller. So the
 * first frame (from the top) whose call site is outside core is the deepest
 * third-party code on the stack: the code that asked for the slow work.
 * Platform plugins (WooCommerce) are skipped once to find the extension or
 * theme that called into them; if none exists the platform itself is returned.
 */
export function findCulprit(frames: readonly Frame[], opts: AttributionOptions = DEFAULT_ATTRIBUTION): Culprit {
  let platformAt = -1;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    const c = componentOf(f.file);
    if (NEUTRAL.has(c.kind) || opts.passthrough.has(c.id)) continue;
    if (opts.platforms.has(c.id)) {
      if (platformAt === -1) platformAt = i;
      continue;
    }
    const result = at(frames, i, c);
    if (platformAt !== -1) result.via = componentOf(frames[platformAt]!.file).id;
    return result;
  }
  if (platformAt !== -1) return at(frames, platformAt, componentOf(frames[platformAt]!.file));
  const hook = hookCallback(frames);
  const call = frames[0]?.fn ?? '???';
  const core: Culprit = { component: CORE, index: -1, call, path: hook ? `${hook} (hook callback) > ... -> ${call}` : frames.length > 1 ? `${frames[frames.length - 1]!.fn} > ... -> ${call}` : call };
  if (hook) core.hookCallback = hook;
  return core;
}

function at(frames: readonly Frame[], i: number, c: Component): Culprit {
  const f = frames[i]!;
  const r: Culprit = { component: c, index: i, call: f.fn, path: '' };
  const caller = frames[i + 1]?.fn;
  if (caller !== undefined) r.caller = caller;
  const rel = componentOf(f.file).rel;
  if (rel !== undefined) r.site = `${rel}:${f.line ?? '?'}`;
  let j = i;
  while (j + 1 < frames.length && componentOf(frames[j + 1]!.file).id === c.id) j++;
  const entry = frames[j + 1]?.fn;
  if (entry !== undefined && j > i) r.entry = entry;
  // Function names inside the culprit run, outermost first, ending at the call it made.
  const names = frames.slice(i + 1, j + 2).map((x) => x.fn).reverse();
  const shown = names.length > 4 ? [names[0]!, '...', ...names.slice(-2)] : names;
  r.path = [...shown].join(' > ') + (shown.length ? ' -> ' : '') + f.fn;
  return r;
}

/** Innermost function invoked by WP_Hook (a frame whose call site is class-wp-hook.php). */
export function hookCallback(frames: readonly Frame[]): string | undefined {
  for (const f of frames) {
    if (f.file !== undefined && /\/class-wp-hook\.php$/.test(f.file)) return f.fn;
  }
  return undefined;
}

/**
 * Owner of the code running inside frame i: the call site printed on the frame
 * above it is inside this frame's function body. The innermost frame has no
 * body location; it is a PHP internal when the wait class says so.
 */
export function frameOwner(frames: readonly Frame[], i: number, wait: WaitClass): Component {
  if (i > 0) return componentOf(frames[i - 1]!.file);
  return wait === 'cpu' && !CPU_FNS.has(frames[0]!.fn.toLowerCase()) ? componentOf(frames[0]!.file) : PHP;
}

export function isInclude(fn: string): boolean {
  return fn === 'require' || fn === 'require_once' || fn === 'include' || fn === 'include_once';
}
