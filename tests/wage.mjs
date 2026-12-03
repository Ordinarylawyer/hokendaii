// 賃金センサス（賃金構造基本統計調査）から休業損害・逸失利益の基礎収入を出すテスト
import assert from 'node:assert/strict';
import { wageCensus, wageAgeClass, wageTableFor, emptyCase } from '../site/js/app/detail.mjs';
import { emptyState, normalize } from '../site/js/app/model.mjs';
import { DATA } from '../site/js/data.mjs';

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  NG  ', name); console.log(e.message); } };
const W = DATA.wageCensus;
const annual = (y, sex, edu = 'all', age = 'all') => { const [m, b] = W.tables.find((x) => x.year === y).data[sex][edu][age]; return Math.round((m * 12 + b) * 1000); };

t('平成21年から令和7年まで、男女計・男・女 × 学歴 × 年齢計・年齢階級の表がある', () => {
  assert.deepEqual(W.tables.map((x) => x.year), Array.from({ length: 17 }, (_, i) => 2009 + i));
  assert.deepEqual(W.ages, ['all', '-19', '20-24', '25-29', '30-34', '35-39', '40-44', '45-49', '50-54', '55-59', '60-64', '65-69', '70-']);
  assert.deepEqual(W.tables.find((x) => x.year === 2019).edus, ['中学', '高校', '高専・短大', '大学・大学院']);
  assert.deepEqual(W.tables.find((x) => x.year === 2020).edus, ['中学', '高校', '専門学校', '高専・短大', '大学', '大学院']);
});

t('年収（きまって支給する現金給与額×12＋年間賞与その他特別給与額）が、表の値と合う', () => {
  // 令和7年 表番号1 産業計・企業規模計（10人以上）：男女計・学歴計・年齢計 370.5千円・1,009.6千円、高校・〜19歳 226.0千円・159.3千円
  assert.equal(annual(2025, 'all'), 5455600);
  assert.equal(annual(2025, 'all', '高校', '-19'), 2871300);
  // よく使われる値：平成30年・令和元年・令和2年の男・学歴計・全年齢
  assert.equal(annual(2018, 'male'), 5584500);
  assert.equal(annual(2019, 'male'), 5609700);
  assert.equal(annual(2020, 'male'), 5459500);
});

t('年齢階級・使う表', () => {
  assert.deepEqual([wageAgeClass(18), wageAgeClass(20), wageAgeClass(29), wageAgeClass(69), wageAgeClass(70), wageAgeClass(null)], ['-19', '20-24', '25-29', '65-69', '70-', null]);
  assert.equal(wageTableFor(2023, '2023-05-01', 'year').year, 2023);
  assert.equal(wageTableFor(2023, '2023-05-01', 'published').year, 2022);   // 令和5年の表は令和6年3月公開
  assert.equal(wageTableFor(2026, '2026-05-01', 'year').year, 2025);         // まだない年は最新の表
  assert.equal(wageTableFor(2005, '2005-05-01', 'year'), null);
});

t('条件を選んで、年収・割合・日額（÷365、円未満切り捨て）を出し、出典と条件を書く', () => {
  const k = { ...emptyCase(), birth: '1990-05-01', fixedDate: '2024-03-31' };
  const r = wageCensus({ basis: 'accident', pick: 'year', sex: 'male', edu: 'all', age: 'all', rate: '100' }, k, { accidentDate: '2018-06-01' });
  assert.equal(r.ok, true);
  assert.deepEqual([r.annual, r.rated, r.daily], [5584500, 5584500, Math.floor(5584500 / 365)]);
  assert.match(r.text, /^平成30年賃金構造基本統計調査（産業計・企業規模計・男・学歴計・全年齢）年収5,584,500円/);
  // 割合・年齢から選ぶ・症状固定時
  const f = wageCensus({ basis: 'fixed', pick: 'year', sex: 'female', edu: '大学', age: 'auto', rate: '80' }, k, { accidentDate: '2018-06-01' });
  assert.equal(f.table.year, 2024); assert.equal(f.age, '30-34');
  assert.equal(f.rated, Math.floor(annual(2024, 'female', '大学', '30-34') * 0.8));
  assert.match(f.text, /女・大学・30〜34歳（症状固定時33歳）/);
  // 令和元年以前の「大学」は「大学・大学院」
  const u = wageCensus({ basis: 'year', year: '2019', sex: 'male', edu: '大学', age: 'all' }, k, {});
  assert.equal(u.edu, '大学・大学院'); assert.match(u.note, /大学・大学院/);
  // 令和元年以前に専門学校はない
  assert.equal(wageCensus({ basis: 'year', year: '2019', sex: 'male', edu: '専門学校', age: 'all' }, k, {}).ok, false);
  // 該当者がいない年齢階級
  assert.equal(wageCensus({ basis: 'year', year: '2025', sex: 'male', edu: '大学', age: '-19' }, k, {}).ok, false);
  // 事故日がない
  assert.equal(wageCensus({ basis: 'accident' }, k, { accidentDate: '' }).ok, false);
});

t('保存した入力に条件が残る（古い保存データも読める）', () => {
  const s = emptyState();
  s.detail.wage = { basis: 'fixed', year: '', pick: 'published', sex: 'female', edu: '高校', age: 'auto', rate: '90' };
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(s))).detail.wage, s.detail.wage);
  const old = JSON.parse(JSON.stringify(s)); delete old.detail.wage;
  assert.equal(normalize(old).detail.wage.basis, 'accident');
});

console.log(`wage: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
