// 日付の入力：元号（令和7年4月1日・R7.4.1 など）と西暦
import assert from 'node:assert/strict';
import { parseJpDate, parseJpMonth, jpDate, jpMonth } from '../site/js/app/jpdate.mjs';

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  NG  ', name); console.log(e.message); } };
const iso = (s) => parseJpDate(s).iso;

t('元号の書き方（正式名・略記・全角・元年）を読む', () => {
  for (const s of ['令和7年4月1日', '令和7年4月1', 'R7.4.1', 'r7/4/1', 'R07-04-01', '令7.4.1', '令和７年４月１日', 'Ｒ７．４．１']) assert.equal(iso(s), '2025-04-01', s);
  assert.equal(iso('令和元年5月1日'), '2019-05-01');
  assert.equal(iso('H31.4.30'), '2019-04-30');
  assert.equal(iso('平成元年1月8日'), '1989-01-08');
  assert.equal(iso('昭和64年1月7日'), '1989-01-07');
  assert.equal(iso('S50.10.24'), '1975-10-24');
  assert.equal(iso('大正15年12月25日'), '1926-12-25');
  assert.equal(iso('昭和元年12月25日'), '1926-12-25');
});

t('西暦の書き方も読む', () => {
  for (const s of ['2025-04-01', '2025/4/1', '2025.4.1', '2025年4月1日', '20250401', '２０２５－０４－０１']) assert.equal(iso(s), '2025-04-01', s);
  assert.equal(iso(''), '');
});

t('ない日付・元号の期間の外・読めない文字はエラー', () => {
  assert.ok(parseJpDate('R7.2.30').error);
  assert.ok(parseJpDate('M1.1.1').error);
  assert.ok(parseJpDate('2025-13-01').error);
  assert.ok(parseJpDate('あした').error);
});

t('改元をまたいだ書き方は、正しい元号に直して読む', () => {
  assert.deepEqual(parseJpDate('H31.5.1'), { iso: '2019-05-01', note: '平成31年5月1日は令和元年5月1日として読みました。' });
  assert.equal(jpDate(iso('H31.5.1')), '令和元年5月1日');
  assert.equal(iso('平成32年1月1日'), '2020-01-01');
  assert.equal(iso('R1.4.30'), '2019-04-30');
  assert.equal(jpDate(iso('R1.4.30')), '平成31年4月30日');
  assert.equal(jpDate(iso('S64.1.8')), '平成元年1月8日');
  assert.equal(parseJpDate('R7.4.1').note, undefined);
});

t('元号で見せる', () => {
  assert.equal(jpDate('2025-04-01'), '令和7年4月1日');
  assert.equal(jpDate('2019-05-01'), '令和元年5月1日');
  assert.equal(jpDate('2019-04-30'), '平成31年4月30日');
  assert.equal(jpDate('1989-01-07'), '昭和64年1月7日');
  assert.equal(jpDate(''), '');
  for (const d of ['1975-10-24', '1989-01-08', '2000-02-29', '2026-12-10']) assert.equal(iso(jpDate(d)), d, d);
});

t('年月（診療月）', () => {
  for (const s of ['R7.4', '令和7年4月', '2025-04', '2025/4', '2025年4月']) assert.equal(parseJpMonth(s).iso, '2025-04', s);
  assert.equal(jpMonth('2025-04'), '令和7年4月');
  assert.equal(jpMonth('2019-05'), '令和元年5月');
  assert.ok(parseJpMonth('R7.13').error);
});

console.log(`jpdate: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
