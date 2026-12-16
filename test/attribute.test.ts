import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyWait, componentOf, findCulprit, requestKind, DEFAULT_ATTRIBUTION } from '../src/core/attribute.ts';
import type { Entry, Frame } from '../src/core/parse.ts';

const R = '/var/www/site.example';
const fr = (fn: string, file?: string, line = 1): Frame => (file ? { fn, file: `${R}/${file}`, line } : { fn });

test('componentOf maps paths to owners', () => {
  const cases: [string, string, string?][] = [
    [`${R}/wp-includes/class-wpdb.php`, 'core', 'wp-includes/class-wpdb.php'],
    [`${R}/wp-admin/admin-ajax.php`, 'core', 'wp-admin/admin-ajax.php'],
    [`${R}/index.php`, 'core', 'index.php'],
    [`${R}/wp-cron.php`, 'core', 'wp-cron.php'],
    [`${R}/wp-config.php`, 'config'],
    [`${R}/wp-content/plugins/woocommerce/includes/class-wc-cart.php`, 'plugin:woocommerce', 'includes/class-wc-cart.php'],
    [`${R}/wp-content/plugins/hello.php`, 'plugin:hello', 'hello.php'],
    [`${R}/wp-content/plugins/x/vendor/guzzlehttp/guzzle/src/Client.php`, 'plugin:x', 'vendor/guzzlehttp/guzzle/src/Client.php'],
    [`${R}/wp-content/plugins/elementor/includes/plugins/y.php`, 'plugin:elementor'],
    [`${R}/wp-content/mu-plugins/loader.php`, 'mu-plugin:loader', 'loader.php'],
    [`${R}/wp-content/mu-plugins/acme/acme.php`, 'mu-plugin:acme'],
    [`${R}/wp-content/themes/twentytwentyfive/functions.php`, 'theme:twentytwentyfive', 'functions.php'],
    [`${R}/wp-content/object-cache.php`, 'drop-in:object-cache.php'],
    [`${R}/wp-content/db.php`, 'drop-in:db.php'],
    // Bedrock: content dir "app", core in "wp/", Composer vendor at the root
    ['/srv/www/b.example/releases/20261201/web/app/plugins/acme/acme.php', 'plugin:acme'],
    ['/srv/www/b.example/releases/20261201/web/wp/wp-includes/plugin.php', 'core'],
    ['/srv/www/b.example/releases/20261201/vendor/monolog/monolog/src/Logger.php', 'vendor:monolog/monolog'],
    ['/usr/share/php/Foo/Bar.php', 'other:php/Foo'],
    ['foo.php', 'other:foo.php', 'foo.php'],
    ['/foo.php', 'other:foo.php', 'foo.php'],
    ['C:\\inetpub\\site\\wp-content\\plugins\\acme\\a.php', 'plugin:acme'],
  ];
  for (const [path, id, rel] of cases) {
    const c = componentOf(path);
    assert.equal(c.id, id, path);
    if (rel) assert.equal(c.rel, rel, path);
  }
  assert.equal(componentOf(undefined).kind, 'php');
});

test('classifyWait reads the blocking frame and its call site', () => {
  const W = (frames: Frame[]) => classifyWait(frames);
  assert.equal(W([fr('curl_exec', 'wp-includes/Requests/src/Transport/Curl.php')]), 'http');
  assert.equal(W([fr('mysqli_query', 'wp-includes/class-wpdb.php')]), 'db');
  assert.equal(W([fr('execute', 'wp-content/plugins/x/src/Db/PdoConnection.php')]), 'db');
  assert.equal(W([fr('usleep', 'wp-content/plugins/x/a.php')]), 'sleep');
  assert.equal(W([fr('session_start', 'wp-content/mu-plugins/s.php')]), 'lock');
  assert.equal(W([fr('connect', 'wp-content/object-cache.php')]), 'cache');
  assert.equal(W([fr('get', 'wp-content/plugins/redis-cache/includes/predis/src/Client.php')]), 'cache');
  assert.equal(W([fr('get', 'wp-content/plugins/x/src/Registry.php')]), 'cpu', 'get() outside a cache client is user code');
  assert.equal(W([fr('fread', 'wp-includes/Requests/src/Transport/Fsockopen.php')]), 'http');
  assert.equal(W([fr('fread', 'wp-content/plugins/x/import.php')]), 'filesystem');
  assert.equal(W([fr('stream_socket_client', 'wp-includes/PHPMailer/SMTP.php')]), 'smtp');
  assert.equal(W([fr('writeImage', 'wp-content/plugins/x/conv.php')]), 'image');
  assert.equal(W([fr('preg_replace_callback', 'wp-includes/shortcodes.php')]), 'cpu');
  assert.equal(W([fr('file_put_contents', 'wp-content/plugins/x/cache.php')]), 'filesystem');
  assert.equal(W([]), 'unknown');
});

test('culprit: plugin that called the slow core API', () => {
  const frames = [
    fr('curl_exec', 'wp-includes/Requests/src/Transport/Curl.php', 205),
    fr('request', 'wp-includes/class-wp-http.php', 395),
    fr('wp_remote_post', 'wp-content/plugins/acme/includes/client.php', 71),
    fr('request', 'wp-content/plugins/acme/includes/method.php', 118),
    fr('fetch_rates', 'wp-content/plugins/acme/includes/method.php', 96),
    fr('calculate_shipping', 'wp-content/plugins/woocommerce/includes/abstracts/abstract-wc-shipping-method.php', 345),
    fr('require', 'index.php', 17),
  ];
  const c = findCulprit(frames);
  assert.equal(c.component.id, 'plugin:acme');
  assert.equal(c.index, 2);
  assert.equal(c.call, 'wp_remote_post');
  assert.equal(c.caller, 'request');
  assert.equal(c.entry, 'calculate_shipping');
  assert.equal(c.site, 'includes/client.php:71');
  assert.equal(c.path, 'calculate_shipping > fetch_rates > request -> wp_remote_post');
  assert.equal(c.via, undefined, 'WooCommerce called the plugin, not the other way round');
});

test('culprit: extension calling through WooCommerce is blamed, via WooCommerce', () => {
  const frames = [
    fr('mysqli_query', 'wp-includes/class-wpdb.php', 2349),
    fr('get_results', 'wp-content/plugins/woocommerce/src/Internal/DataStores/Orders/OrdersTableQuery.php', 1200),
    fr('wc_get_orders', 'wp-content/plugins/acme-reports/src/Report.php', 40),
    fr('build', 'wp-content/plugins/acme-reports/src/Admin.php', 12),
  ];
  const c = findCulprit(frames);
  assert.equal(c.component.id, 'plugin:acme-reports');
  assert.equal(c.via, 'plugin:woocommerce');
  assert.equal(c.call, 'wc_get_orders');
});

test('culprit: WooCommerce alone is blamed when no extension is below it', () => {
  const frames = [
    fr('mysqli_query', 'wp-includes/class-wpdb.php', 2349),
    fr('get_var', 'wp-content/plugins/woocommerce/includes/class-wc-session-handler.php', 498),
    fr('init', 'wp-includes/class-wp-hook.php', 324),
  ];
  assert.equal(findCulprit(frames).component.id, 'plugin:woocommerce');
  const none = findCulprit(frames, { ...DEFAULT_ATTRIBUTION, platforms: new Set() });
  assert.equal(none.component.id, 'plugin:woocommerce');
});

test('culprit: db.php drop-ins and Query Monitor are looked through', () => {
  const frames = [
    fr('mysqli_query', 'wp-includes/class-wpdb.php', 2349),
    fr('_do_query', 'wp-includes/class-wpdb.php', 2286),
    fr('query', 'wp-content/db.php', 40),
    fr('get_results', 'wp-content/plugins/query-monitor/classes/Collector.php', 7),
    fr('get_col', 'wp-content/themes/shop/inc/filters.php', 88),
  ];
  assert.equal(findCulprit(frames).component.id, 'theme:shop');
});

test('culprit: core-only stacks name the innermost hook callback', () => {
  const frames = [
    fr('curl_exec', 'wp-includes/Requests/src/Transport/Curl.php', 205),
    fr('wp_remote_post', 'wp-includes/update.php', 432),
    fr('wp_update_plugins', 'wp-includes/class-wp-hook.php', 324),
    fr('apply_filters', 'wp-includes/class-wp-hook.php', 348),
    fr('do_action_ref_array', 'wp-cron.php', 191),
  ];
  const c = findCulprit(frames);
  assert.equal(c.component.id, 'core');
  assert.equal(c.hookCallback, 'wp_update_plugins');
  assert.equal(c.path, 'wp_update_plugins (hook callback) > ... -> curl_exec');
});

test('requestKind uses the entry script and WordPress routing frames', () => {
  const e = (script: string, frames: Frame[] = []): Entry => ({ time: '', pool: 'p', pid: 1, script: `${R}/${script}`, frames, source: '', line: 1 });
  assert.equal(requestKind(e('wp-admin/admin-ajax.php')), 'admin-ajax');
  assert.equal(requestKind(e('wp-cron.php')), 'wp-cron');
  assert.equal(requestKind(e('xmlrpc.php')), 'xmlrpc');
  assert.equal(requestKind(e('wp-admin/edit.php')), 'wp-admin');
  assert.equal(requestKind(e('index.php', [fr('serve_request', 'wp-includes/rest-api.php')])), 'rest-api');
  assert.equal(requestKind(e('index.php', [fr('do_wc_ajax', 'wp-includes/class-wp-hook.php')])), 'wc-ajax');
  assert.equal(requestKind(e('index.php')), 'front-end');
});
