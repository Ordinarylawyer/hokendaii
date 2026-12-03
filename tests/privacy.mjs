// 入力を外に出さないための約束を確かめる
// - CSP で外部との通信を禁止している
// - 通信・保存の API を使っていない（fetch・XMLHttpRequest・WebSocket・sendBeacon・localStorage・sessionStorage・indexedDB・cookie）
//   例外：site/js/app/store.mjs だけは、空の共通書式（ひな形）を覚えるために IndexedDB を使う。入力した事件の情報は保存しない
// - 外部の URL からスクリプト・スタイルを読んでいない
// - style 属性を使っていない（CSP で禁止しているため、使うと表示が崩れる）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0, pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  NG  ', name); console.log(e.message); } };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  if (['.git', 'node_modules', 'reference', 'local'].includes(e.name)) return [];
  const p = path.join(d, e.name);
  return e.isDirectory() ? walk(p) : [p];
});

const html = fs.readFileSync(path.join(root, 'site/index.html'), 'utf8');
const jsFiles = walk(path.join(root, 'site/js')).filter((f) => /\.m?js$/.test(f));
t('CSP で通信を禁止', () => {
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /default-src 'self'/);
  assert.doesNotMatch(html, /unsafe-inline|unsafe-eval/);
});
t('外部のスクリプト・スタイルを読まない', () => {
  assert.doesNotMatch(html, /<(script|link(?![^>]*rel="canonical"))[^>]+(src|href)="https?:/);
  for (const f of jsFiles) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /\bimport\s*\(|from\s+['"]https?:/, path.relative(root, f));
});
const STORE = path.join(root, 'site/js/app/store.mjs');
t('通信・保存の API を使わない', () => {
  for (const f of jsFiles) {
    const src = fs.readFileSync(f, 'utf8');
    const banned = f === STORE ? /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|document\.cookie|eval|Function\()\b/ : /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|eval|Function\()\b/;
    assert.doesNotMatch(src, banned, path.relative(root, f));
  }
});
t('ブラウザに覚えるのは空の共通書式だけ', () => {
  const store = fs.readFileSync(STORE, 'utf8');
  assert.doesNotMatch(store, /\bimport\b/, 'store.mjs は入力（state）を読まない');
  const main = fs.readFileSync(path.join(root, 'site/js/app/main.mjs'), 'utf8');
  const calls = main.match(/saveTemplate\([^)]*\)/g) || [];
  assert.deepEqual(calls, ['saveTemplate(f.name, buf)'], 'saveTemplate は読み込ませたファイルを保存する 1 か所だけ');
  // 保存は「入力欄が空の共通書式」の分岐（if (c.blank) { … } else { … } の前半）の中だけ
  const blankAt = main.indexOf('if (c.blank) {'), elseAt = main.indexOf('} else {', blankAt), saveAt = main.indexOf('saveTemplate(f.name, buf)');
  assert.ok(blankAt > 0 && blankAt < saveAt && saveAt < elseAt, '入力欄が空のときだけ保存する');
  for (const f of jsFiles) if (f !== STORE && !f.endsWith('main.mjs')) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /store\.mjs/, path.relative(root, f));
});
t('style 属性を使わない', () => {
  // xlsx.mjs は Excel の XML（罫線の style="thin" など）を書くので除く
  for (const f of [path.join(root, 'site/index.html'), ...jsFiles.filter((x) => !x.endsWith(`${path.sep}xlsx.mjs`))]) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /\sstyle="/, path.relative(root, f));
});
t('X 等に貼ったときのカード（OGP）', () => {
  const meta = (attr, name) => { const m = html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`)); return m ? m[1] : null; };
  const base = 'https://ordinarylawyer.github.io/hokendaii/';
  assert.equal(meta('property', 'og:url'), base);
  const img = meta('property', 'og:image');
  assert.ok(img && img.startsWith(base), `og:image が自分の公開ページの画像を指していない：${img}`);
  assert.ok(fs.existsSync(path.join(root, 'site', img.slice(base.length))), `og:image のファイルが site/ にない：${img}`);
  for (const f of ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png']) assert.ok(fs.existsSync(path.join(root, 'site', f)), `site/${f} がない`);
  assert.ok(meta('property', 'og:title') && meta('property', 'og:description'));
  assert.equal(meta('name', 'twitter:card'), 'summary_large_image');
  assert.ok(html.includes(`<link rel="canonical" href="${base}">`), `canonical が公開ページを指していない`);
});
t('参考資料をリポジトリに入れない', () => {
  const gi = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
  assert.match(gi, /^reference\//m);
  assert.match(gi, /^\*\.pdf$/m);
});
t('公開しない語をリポジトリに書かない', () => {
  // 語の一覧そのものは公開しないため、リポジトリに入れない tests/local/denylist.txt（1行1語、# はコメント）に置く。
  // ファイルがなければこの検査は行わない
  const list = path.join(root, 'tests', 'local', 'denylist.txt');
  if (!fs.existsSync(list)) { console.log('  skip 公開しない語の一覧（tests/local/denylist.txt）がありません'); return; }
  const words = fs.readFileSync(list, 'utf8').split(/\r?\n/).map((x) => x.trim()).filter((x) => x && !x.startsWith('#'));
  for (const f of walk(root)) {
    if (!/\.(js|mjs|md|html|css|json|svg|txt|yml)$|(^|\/)\.gitignore$/.test(f)) continue;
    const src = fs.readFileSync(f, 'utf8');
    for (const w of words) assert.ok(!src.includes(w), `${path.relative(root, f)} に公開しない語があります`);
  }
});
console.log(`privacy: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
