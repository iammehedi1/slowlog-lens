/**
 * Seeded generator for the synthetic sample slowlogs in examples/.
 *
 * Every stack follows real WordPress 6.x / WooCommerce 9.x call shapes (hook
 * dispatch through WP_Hook, Requests transports, wpdb, PHPMailer, Action
 * Scheduler). Paths, hosts, plugin and theme names other than WordPress core
 * and WooCommerce are fictional. Output is byte-for-byte reproducible.
 *
 *   tsx scripts/gen-samples.ts            writes examples/*.log(.gz)
 *   tsx scripts/gen-samples.ts --bench N  writes N MB to .tmp/bench.log
 */
import { mkdirSync, writeFileSync, createWriteStream } from 'node:fs';
import { gzipSync } from 'node:zlib';

type F = [fn: string, file: string, line: number];

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Stack building blocks, written outermost first (reading order), reversed on output.

const ROOT = '/var/www/northwind-outfitters.example/htdocs';
const W = (p: string) => `${ROOT}/${p}`;
const WC = (p: string) => W(`wp-content/plugins/woocommerce/${p}`);
const AS = (p: string) => WC(`packages/action-scheduler/${p}`);
const TH = (p: string) => W(`wp-content/themes/northwind/${p}`);
const ACME = (p: string) => W(`wp-content/plugins/acme-shipping-rates/${p}`);
const LL = (p: string) => W(`wp-content/plugins/ledgerline-erp-sync/${p}`);
const PX = (p: string) => W(`wp-content/plugins/pixelpress-optimizer/${p}`);
const VK = (p: string) => W(`wp-content/plugins/vaultkeeper-backup/${p}`);

const hook = (site: F): F[] => [site, ['do_action', W('wp-includes/plugin.php'), 517], ['apply_filters', W('wp-includes/class-wp-hook.php'), 348]];
const hookRef = (site: F): F[] => [site, ['do_action', W('wp-includes/plugin.php'), 565], ['apply_filters', W('wp-includes/class-wp-hook.php'), 348]];
const cb = (fn: string): F => [fn, W('wp-includes/class-wp-hook.php'), 324];

const BOOT: F[] = [
  ['require', W('index.php'), 17],
  ['require_once', W('wp-blog-header.php'), 13],
  ['require_once', W('wp-load.php'), 50],
  ['require_once', W('wp-config.php'), 102],
];
const TEMPLATE: F[] = [['require', W('index.php'), 17], ['require_once', W('wp-blog-header.php'), 19]];
const TEMPLATE_INCLUDE: F[] = [...TEMPLATE, ['include', W('wp-includes/template-loader.php'), 106]];

const WC_AJAX = (action: string): F[] => [
  ...TEMPLATE,
  ...hook(['do_action', W('wp-includes/template-loader.php'), 13]),
  cb('do_wc_ajax'),
  ...hook(['do_action', WC('includes/class-wc-ajax.php'), 96]),
  cb(action),
];

const HTTP_CORE: F[] = [
  ['post', W('wp-includes/http.php'), 179],
  ['request', W('wp-includes/class-wp-http.php'), 641],
  ['request', W('wp-includes/class-wp-http.php'), 395],
  ['request', W('wp-includes/Requests/src/Requests.php'), 469],
  ['curl_exec', W('wp-includes/Requests/src/Transport/Curl.php'), 205],
];
const DB = (site: F, method = 'get_results'): F[] => [
  [method, site[1], site[2]],
  ['query', W('wp-includes/class-wpdb.php'), method === 'get_var' ? 3094 : 3145],
  ['_do_query', W('wp-includes/class-wpdb.php'), 2286],
  ['mysqli_query', W('wp-includes/class-wpdb.php'), 2349],
];

const CART_TOTALS: F[] = [
  ['__construct', WC('includes/class-wc-cart.php'), 1440],
  ['calculate', WC('includes/class-wc-cart-totals.php'), 110],
  ['calculate_shipping_totals', WC('includes/class-wc-cart-totals.php'), 135],
  ['calculate_shipping', WC('includes/class-wc-cart-totals.php'), 640],
  ['calculate_shipping', WC('includes/class-wc-cart.php'), 1503],
  ['calculate_shipping_for_package', WC('includes/class-wc-shipping.php'), 270],
  ['get_rates_for_package', WC('includes/class-wc-shipping.php'), 355],
  ['calculate_shipping', WC('includes/abstracts/abstract-wc-shipping-method.php'), 345],
  ['fetch_rates', ACME('includes/class-acme-shipping-method.php'), 96],
  ['request', ACME('includes/class-acme-shipping-method.php'), 118],
  ['wp_remote_post', ACME('includes/class-acme-api-client.php'), 71],
  ...HTTP_CORE,
];

interface Scenario {
  name: string;
  pool: string;
  script: string;
  /** Relative weight per minute (0 = off), given minute offset from start. */
  rate: (m: number) => number;
  frames: (r: () => number) => F[];
}

const S = {
  shippingCart: {
    name: 'acme rates on cart', pool: 'northwind', script: W('index.php'),
    rate: (m: number) => (m >= 100 && m < 131 ? 5.5 : 0.25),
    frames: () => [
      ...TEMPLATE_INCLUDE,
      ['the_content', TH('page.php'), 31],
      ['apply_filters', W('wp-includes/post-template.php'), 256],
      ['apply_filters', W('wp-includes/plugin.php'), 205],
      cb('do_shortcode'),
      ['preg_replace_callback', W('wp-includes/shortcodes.php'), 273],
      ['do_shortcode_tag', W('wp-includes/shortcodes.php'), 273],
      ['cart', W('wp-includes/shortcodes.php'), 434],
      ['shortcode_wrapper', WC('includes/class-wc-shortcodes.php'), 82],
      ['output', WC('includes/class-wc-shortcodes.php'), 105],
      ['calculate_totals', WC('includes/shortcodes/class-wc-shortcode-cart.php'), 93],
      ...CART_TOTALS,
    ],
  },
  shippingCheckout: {
    name: 'acme rates on checkout', pool: 'northwind', script: W('index.php'),
    rate: (m: number) => (m >= 100 && m < 131 ? 4 : 0.15),
    frames: () => [...WC_AJAX('update_order_review'), ['calculate_totals', WC('includes/class-wc-ajax.php'), 371], ...CART_TOTALS],
  },
  wcSession: {
    name: 'woocommerce session read', pool: 'northwind', script: W('index.php'),
    rate: (m: number) => (m >= 100 && m < 131 ? 0.9 : 0.35),
    frames: () => [
      ...BOOT,
      ...hook(['do_action', W('wp-settings.php'), 700]),
      cb('init'),
      ['initialize_session', WC('includes/class-woocommerce.php'), 672],
      ['init', WC('includes/class-woocommerce.php'), 1035],
      ['init_session_cookie', WC('includes/class-wc-session-handler.php'), 72],
      ['get_session', WC('includes/class-wc-session-handler.php'), 135],
      ...DB(['', WC('includes/class-wc-session-handler.php'), 498], 'get_var'),
    ],
  },
  redis: {
    name: 'object cache connect', pool: 'northwind', script: W('index.php'),
    rate: (m: number) => (m >= 140 && m < 147 ? 9 : 0.05),
    frames: (r: () => number) => r() < 0.75
      ? [
          ...BOOT,
          ['wp_start_object_cache', W('wp-settings.php'), 131],
          ['wp_cache_init', W('wp-includes/load.php'), 871],
          ['__construct', W('wp-content/object-cache.php'), 354],
          ['connect_using_phpredis', W('wp-content/object-cache.php'), 612],
          ['connect', W('wp-content/object-cache.php'), 803],
        ]
      : [
          ...BOOT,
          ...hook(['do_action', W('wp-settings.php'), 700]),
          cb('init'),
          ['get_option', WC('includes/class-woocommerce.php'), 701],
          ['wp_cache_get', W('wp-includes/option.php'), 162],
          ['get', W('wp-content/object-cache.php'), 165],
          ['get', W('wp-content/object-cache.php'), 1418],
        ],
  },
  themeQuery: {
    name: 'theme filter counts', pool: 'northwind', script: W('index.php'),
    rate: () => 0.7,
    frames: () => [
      ...TEMPLATE_INCLUDE,
      ['get_template_part', TH('woocommerce/archive-product.php'), 42],
      ['locate_template', W('wp-includes/general-template.php'), 206],
      ['load_template', W('wp-includes/template.php'), 749],
      ['require', W('wp-includes/template.php'), 812],
      ['northwind_filter_counts', TH('template-parts/shop-filters.php'), 27],
      ['get_posts', TH('inc/filters.php'), 88],
      ['query', W('wp-includes/post.php'), 2551],
      ['get_posts', W('wp-includes/class-wp-query.php'), 3880],
      ...DB(['', W('wp-includes/class-wp-query.php'), 3260], 'get_col'),
    ],
  },
  erpSync: {
    name: 'ledgerline order export', pool: 'northwind-admin', script: W('wp-admin/admin-ajax.php'),
    rate: (m: number) => (m % 5 === 0 ? 1.6 : 0.3),
    frames: (r: () => number) => {
      const head: F[] = [
        ...hook(['do_action', W('wp-admin/admin-ajax.php'), 192]),
        cb('maybe_handle'),
        ['handle', AS('lib/WP_Async_Request.php'), 147],
        ['run', AS('classes/ActionScheduler_AsyncRequest_QueueRunner.php'), 52],
        ['do_batch', AS('classes/ActionScheduler_QueueRunner.php'), 172],
        ['process_action', AS('classes/ActionScheduler_QueueRunner.php'), 216],
        ['execute', AS('classes/abstracts/ActionScheduler_Abstract_QueueRunner.php'), 88],
        ['do_action_ref_array', AS('classes/actions/ActionScheduler_Action.php'), 22],
        ...hookRef(['do_action_ref_array', AS('classes/actions/ActionScheduler_Action.php'), 22]).slice(1),
        cb('push_order'),
        ['send', LL('src/Plugin.php'), 88],
      ];
      if (r() < 0.2) return [...head, ['backoff', LL('src/Sync/OrderExporter.php'), 71], ['usleep', LL('src/Sync/Retry.php'), 34]];
      return [
        ...head,
        ['request', LL('src/Sync/OrderExporter.php'), 58],
        ['request', LL('src/Http/ErpClient.php'), 41],
        ['wait', LL('vendor/guzzlehttp/guzzle/src/Client.php'), 189],
        ['waitIfPending', LL('vendor/guzzlehttp/promises/src/Promise.php'), 75],
        ['invokeWaitFn', LL('vendor/guzzlehttp/promises/src/Promise.php'), 247],
        ['execute', LL('vendor/guzzlehttp/promises/src/Promise.php'), 269],
        ['tick', LL('vendor/guzzlehttp/guzzle/src/Handler/CurlMultiHandler.php'), 228],
        ['curl_multi_exec', LL('vendor/guzzlehttp/guzzle/src/Handler/CurlMultiHandler.php'), 159],
      ];
    },
  },
  cronUpdates: {
    name: 'core update check', pool: 'northwind-admin', script: W('wp-cron.php'),
    rate: (m: number) => (m % 30 < 2 ? 1.2 : 0.02),
    frames: (r: () => number) => [
      ...hookRef(['do_action_ref_array', W('wp-cron.php'), 191]),
      ...(r() < 0.6
        ? [cb('wp_update_plugins'), ['wp_remote_post', W('wp-includes/update.php'), 432] as F]
        : [cb('wp_update_themes'), ['wp_remote_post', W('wp-includes/update.php'), 717] as F]),
      ...HTTP_CORE,
    ],
  },
  backup: {
    name: 'vaultkeeper archive', pool: 'northwind-admin', script: W('wp-cron.php'),
    rate: (m: number) => (m >= 60 && m < 78 ? 1.1 : 0),
    frames: (r: () => number) => [
      ...hookRef(['do_action_ref_array', W('wp-cron.php'), 191]),
      cb('run_scheduled_backup'),
      ['create', VK('includes/class-vk-scheduler.php'), 64],
      ['add_directory', VK('includes/class-vk-archiver.php'), 118],
      r() < 0.7 ? ['addFile', VK('includes/class-vk-archiver.php'), 211] : ['md5_file', VK('includes/class-vk-archiver.php'), 205],
    ],
  },
  imageRest: {
    name: 'pixelpress webp', pool: 'northwind-admin', script: W('index.php'),
    rate: (m: number) => (m >= 20 && m < 45 ? 0.8 : 0.08),
    frames: (r: () => number) => [
      ['require', W('index.php'), 17],
      ['wp', W('wp-blog-header.php'), 16],
      ['main', W('wp-includes/functions.php'), 1336],
      ['parse_request', W('wp-includes/class-wp.php'), 780],
      ...hookRef(['do_action_ref_array', W('wp-includes/class-wp.php'), 415]),
      cb('rest_api_loaded'),
      ['serve_request', W('wp-includes/rest-api.php'), 428],
      ['dispatch', W('wp-includes/rest-api/class-wp-rest-server.php'), 440],
      ['respond_to_request', W('wp-includes/rest-api/class-wp-rest-server.php'), 1063],
      ['optimize_attachment', W('wp-includes/rest-api/class-wp-rest-server.php'), 1230],
      ['convert', PX('includes/class-pixelpress-rest.php'), 77],
      r() < 0.55 ? ['writeImage', PX('includes/class-pixelpress-converter.php'), 143] : ['resizeImage', PX('includes/class-pixelpress-converter.php'), 131],
    ],
  },
  sessionLock: {
    name: 'geo pricing session', pool: 'northwind', script: W('index.php'),
    rate: (m: number) => (m >= 100 && m < 131 ? 1.3 : 0.12),
    frames: () => [
      ...BOOT,
      ['include_once', W('wp-settings.php'), 395],
      ['session_start', W('wp-content/mu-plugins/nw-geo-pricing.php'), 23],
    ],
  },
  checkoutMail: {
    name: 'new order email over SMTP', pool: 'northwind', script: W('index.php'),
    rate: (m: number) => (m >= 100 && m < 131 ? 0.5 : 0.18),
    frames: () => [
      ...WC_AJAX('checkout'),
      ['process_checkout', WC('includes/class-wc-ajax.php'), 481],
      ['process_order_payment', WC('includes/class-wc-checkout.php'), 1311],
      ['process_payment', WC('includes/class-wc-checkout.php'), 1058],
      ['update_status', WC('includes/gateways/cod/class-wc-gateway-cod.php'), 362],
      ['save', WC('includes/class-wc-order.php'), 371],
      ['status_transition', WC('includes/class-wc-order.php'), 238],
      ...hook(['do_action', WC('includes/class-wc-order.php'), 404]),
      cb('send_transactional_email'),
      ...hookRef(['do_action_ref_array', WC('includes/class-wc-emails.php'), 174]).slice(0),
      cb('trigger'),
      ['send', WC('includes/emails/class-wc-email-new-order.php'), 147],
      ['wp_mail', WC('includes/emails/class-wc-email.php'), 989],
      ['send', W('wp-includes/pluggable.php'), 549],
      ['postSend', W('wp-includes/PHPMailer/PHPMailer.php'), 1654],
      ['smtpSend', W('wp-includes/PHPMailer/PHPMailer.php'), 1694],
      ['smtpConnect', W('wp-includes/PHPMailer/PHPMailer.php'), 1879],
      ['connect', W('wp-includes/PHPMailer/PHPMailer.php'), 2244],
      ['getSMTPConnection', W('wp-includes/PHPMailer/SMTP.php'), 371],
      ['stream_socket_client', W('wp-includes/PHPMailer/SMTP.php'), 466],
    ],
  },
} satisfies Record<string, Scenario>;

// ---------------------------------------------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function stamp(d: Date, micro?: number): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const base = `${p(d.getUTCDate())}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
  return micro === undefined ? `[${base}]` : `[${base}.${String(micro).padStart(6, '0')}]`;
}

export interface EntryOptions {
  depth?: number;
  micro?: boolean;
}

export function formatEntry(r: () => number, time: Date, pool: string, pid: number, script: string, framesOuterFirst: F[], o: EntryOptions = {}): string {
  const frames = [...framesOuterFirst].reverse().slice(0, o.depth ?? 64);
  let addr = 0x7f0000000000 + Math.floor(r() * 0xffffff) * 0x1000 + 0x14000;
  const lines = [`${stamp(time, o.micro ? Math.floor(r() * 1e6) : undefined)}  [pool ${pool}] pid ${pid}`, `script_filename = ${script}`];
  for (const [fn, file, line] of frames) {
    lines.push(`[0x0000${addr.toString(16)}] ${fn}() ${file}:${line}`);
    addr -= 0x60 + Math.floor(r() * 6) * 0x10;
  }
  return lines.join('\n') + '\n';
}

function poisson(r: () => number, lambda: number): number {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= r();
  } while (p > L);
  return k - 1;
}

/** Main sample: a WooCommerce store over 3 hours with a shipping API incident and a Redis blip. */
export function storeSample(seed = 2026): string {
  const r = rng(seed);
  const start = Date.UTC(2026, 11, 14, 9, 0, 0);
  const pids: Record<string, number[]> = {
    northwind: Array.from({ length: 48 }, (_, i) => 21400 + i * 7 + Math.floor(r() * 5)),
    'northwind-admin': Array.from({ length: 12 }, (_, i) => 23100 + i * 11 + Math.floor(r() * 7)),
  };
  const out: string[] = [];
  for (let m = 0; m < 180; m++) {
    const events: { t: number; s: Scenario }[] = [];
    for (const s of Object.values(S) as Scenario[]) {
      const n = poisson(r, s.rate(m));
      for (let i = 0; i < n; i++) events.push({ t: start + m * 60000 + Math.floor(r() * 60000), s });
    }
    events.sort((a, b) => a.t - b.t);
    for (const { t, s } of events) {
      const pool = pids[s.pool]!;
      out.push(formatEntry(r, new Date(t), s.pool, pool[Math.floor(r() * pool.length)]!, s.script, s.frames(r)));
    }
  }
  return out.join('\n');
}

/**
 * Legacy sample: PHP 7.4 / WordPress 5.8 file layout, log_level = debug
 * (microsecond stamps), request_slowlog_trace_depth = 20, CRLF line endings,
 * and a file that starts mid-entry after rotation.
 */
export function legacySample(seed = 74): string {
  const r = rng(seed);
  const root = '/home/clients/harbor-and-hearth.example/public_html';
  const L = (p: string) => `${root}/${p}`;
  const http: F[] = [
    ['wp_remote_get', L('wp-content/plugins/stocksync-feed/includes/class-feed-client.php'), 54],
    ['get', L('wp-includes/http.php'), 271],
    ['request', L('wp-includes/class-http.php'), 597],
    ['request', L('wp-includes/class-http.php'), 394],
    ['request', L('wp-includes/class-requests.php'), 381],
    ['curl_exec', L('wp-includes/Requests/Transport/cURL.php'), 162],
  ];
  const deep: F[] = [
    ['require', L('index.php'), 17],
    ['require_once', L('wp-blog-header.php'), 19],
    ['include', L('wp-includes/template-loader.php'), 106],
    ['get_header', L('wp-content/themes/harbor/front-page.php'), 3],
    ['locate_template', L('wp-includes/general-template.php'), 48],
    ['load_template', L('wp-includes/template.php'), 724],
    ['require_once', L('wp-includes/template.php'), 770],
    ['get_template_part', L('wp-content/themes/harbor/header.php'), 31],
    ['locate_template', L('wp-includes/general-template.php'), 204],
    ['load_template', L('wp-includes/template.php'), 724],
    ['require', L('wp-includes/template.php'), 772],
    ['wp_head', L('wp-content/themes/harbor/template-parts/masthead.php'), 9],
    ['do_action', L('wp-includes/general-template.php'), 3009],
    ['do_action', L('wp-includes/plugin.php'), 474],
    ['apply_filters', L('wp-includes/class-wp-hook.php'), 327],
    ['print_stock_banner', L('wp-includes/class-wp-hook.php'), 303],
    ['get_feed', L('wp-content/plugins/stocksync-feed/includes/class-banner.php'), 41],
    ['fetch', L('wp-content/plugins/stocksync-feed/includes/class-feed.php'), 77],
    ...http,
  ];
  const boot: F[] = [
    ['require', L('index.php'), 17],
    ['require_once', L('wp-blog-header.php'), 13],
    ['require_once', L('wp-load.php'), 37],
    ['require_once', L('wp-config.php'), 90],
    ['do_action', L('wp-settings.php'), 589],
    ['do_action', L('wp-includes/plugin.php'), 474],
    ['apply_filters', L('wp-includes/class-wp-hook.php'), 327],
  ];
  const optionWrite: F[] = [
    ...boot,
    ['init', L('wp-includes/class-wp-hook.php'), 303],
    ['register', L('wp-content/plugins/harbor-events/harbor-events.php'), 44],
    ['register_post_types', L('wp-content/plugins/harbor-events/includes/class-events.php'), 31],
    ['maybe_flush', L('wp-content/plugins/harbor-events/includes/class-post-types.php'), 112],
    ['flush_rewrite_rules', L('wp-content/plugins/harbor-events/includes/class-post-types.php'), 131],
    ['flush_rules', L('wp-includes/rewrite.php'), 299],
    ['update_option', L('wp-includes/class-wp-rewrite.php'), 1903],
    ['update', L('wp-includes/option.php'), 510],
    ['query', L('wp-includes/wp-db.php'), 2347],
    ['_do_query', L('wp-includes/wp-db.php'), 1924],
    ['mysqli_query', L('wp-includes/wp-db.php'), 2056],
  ];
  // Core Query Loop block rendering: the 20 innermost frames are all core, the theme is cut off.
  const blockQuery: F[] = [
    ['require', L('index.php'), 17],
    ['require_once', L('wp-blog-header.php'), 19],
    ['include', L('wp-includes/template-loader.php'), 106],
    ['get_the_block_template_html', L('wp-includes/template-canvas.php'), 12],
    ['do_blocks', L('wp-includes/block-template.php'), 240],
    ['render_block', L('wp-includes/blocks.php'), 1032],
    ['render', L('wp-includes/blocks.php'), 1006],
    ['render', L('wp-includes/class-wp-block.php'), 246],
    ['render', L('wp-includes/class-wp-block.php'), 246],
    ['render_block_core_post_template', L('wp-includes/class-wp-block.php'), 256],
    ['__construct', L('wp-includes/blocks/post-template.php'), 60],
    ['query', L('wp-includes/class-wp-query.php'), 3601],
    ['get_posts', L('wp-includes/class-wp-query.php'), 3489],
    ['update_post_caches', L('wp-includes/class-wp-query.php'), 3274],
    ['update_postmeta_cache', L('wp-includes/post.php'), 7281],
    ['update_meta_cache', L('wp-includes/post.php'), 7339],
    ['get_results', L('wp-includes/meta.php'), 1092],
    ['query', L('wp-includes/wp-db.php'), 2858],
    ['_do_query', L('wp-includes/wp-db.php'), 1924],
    ['mysqli_query', L('wp-includes/wp-db.php'), 2056],
  ].map((f): F => [f[0] as string, f[1] as string, f[2] as number]);
  const blockDeep: F[] = [...blockQuery.slice(0, 5), ['render_block', L('wp-includes/blocks.php'), 1032], ['render', L('wp-includes/blocks.php'), 1006], ['render', L('wp-includes/class-wp-block.php'), 246], ...blockQuery.slice(5)];
  const out: string[] = [
    // Rotated mid-entry: frames without a header.
    `[0x00007f6a3be1d3a0] apply_filters() ${L('wp-includes/class-wp-hook.php')}:327\n[0x00007f6a3be1d300] do_action() ${L('wp-includes/plugin.php')}:474\n`,
  ];
  const start = Date.UTC(2026, 11, 15, 22, 10, 0);
  for (let i = 0; i < 90; i++) {
    const t = new Date(start + Math.floor(i * 40000 + r() * 30000));
    const pid = 9100 + Math.floor(r() * 30);
    const x = r();
    const frames = x < 0.6 ? deep : x < 0.85 ? optionWrite : blockDeep;
    out.push(formatEntry(r, t, 'harbor', pid, L('index.php'), frames, { depth: 20, micro: true }));
    if (i === 41) out.push(`${stamp(t, 12)}  [pool harbor] pid ${pid}\nscript_filename = ${L('index.php')}\n`);
  }
  return out.join('\n').replace(/\n/g, '\r\n');
}

if (process.argv[1]?.endsWith('gen-samples.ts')) {
  const bench = process.argv.indexOf('--bench');
  if (bench !== -1) {
    const mb = Number(process.argv[bench + 1] ?? 200);
    mkdirSync('.tmp', { recursive: true });
    const ws = createWriteStream('.tmp/bench.log');
    let written = 0;
    let seed = 1;
    const write = (): void => {
      while (written < mb * 1024 * 1024) {
        const chunk = storeSample(seed++);
        written += Buffer.byteLength(chunk);
        if (!ws.write(chunk + '\n')) return void ws.once('drain', write);
      }
      ws.end(() => console.log(`wrote .tmp/bench.log (${(written / 1048576).toFixed(1)} MB)`));
    };
    write();
  } else {
    mkdirSync('examples/rotated', { recursive: true });
    const store = storeSample();
    writeFileSync('examples/northwind-store.slow.log', store);
    writeFileSync('examples/harbor-legacy-php74.slow.log', legacySample());
    // Rotated copy compressed by logrotate: the same day split in two files.
    const cut = store.indexOf('[14-Dec-2026 10:30');
    writeFileSync('examples/rotated/northwind-store.slow.log.1.gz', gzipSync(Buffer.from(store.slice(0, cut)), { level: 9 }));
    writeFileSync('examples/rotated/northwind-store.slow.log', store.slice(cut));
    console.log('wrote examples/*.slow.log');
  }
}
