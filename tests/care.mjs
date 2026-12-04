// よく使うその他積極損害（通院付添費・既払介護費・将来介護費）、平均余命（簡易生命表）、介護保険の将来分の控除（U12）のテスト
import assert from 'node:assert/strict';
import { computeDetail, emptyDetail, emptyCase, lifeTableFor, lifeExpectancy, leibniz } from '../site/js/app/detail.mjs';
import { emptyState, run, toInput, relevantIssueIds, normalize, anonymize, stateFromExample } from '../site/js/app/model.mjs';
import { EXAMPLES } from '../site/js/app/examples.mjs';
import { buildWrites } from '../site/js/app/kyotsu.mjs';
import { readSide } from '../site/js/app/kyotsu-read.mjs';
import { buildListSheets } from '../site/js/app/sheet.mjs';
import { DATA } from '../site/js/data.mjs';

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  NG  ', name); console.log(e.message); } };
const table = (y) => DATA.lifeTables.tables.find((x) => x.year === y);

t('簡易生命表：平成20年から令和7年まで、0〜105歳の男女の平均余命がある', () => {
  const ts = DATA.lifeTables.tables;
  assert.deepEqual(ts.map((x) => x.year), Array.from({ length: 18 }, (_, i) => 2008 + i));
  for (const x of ts) { assert.equal(x.male.length, 106); assert.equal(x.female.length, 106); }
  // 平均寿命（0歳の平均余命）は報道発表資料の値と同じ
  assert.deepEqual([table(2024).male[0], table(2024).female[0]], [81.09, 87.13]);
  assert.deepEqual([table(2025).male[0], table(2025).female[0]], [81.35, 87.33]);
});

t('使う表：公表済みの最新の表／その年の表', () => {
  assert.equal(lifeTableFor('2026-07-23', 'published').year, 2024);   // 令和7年表は令和8年7月24日公表
  assert.equal(lifeTableFor('2026-07-24', 'published').year, 2025);
  assert.equal(lifeTableFor('2024-03-31', 'published').year, 2022);
  assert.equal(lifeTableFor('2024-03-31', 'year').year, 2024);
  assert.equal(lifeTableFor('2027-01-10', 'year').year, 2025);          // まだない年は、持っている最新の表
  assert.equal(lifeTableFor('2009-01-01', 'published'), null);          // 平成20年表の公表より前
});

t('平均余命：症状固定日の年齢・性別から引き、年未満を切り捨てる', () => {
  const kase = { ...emptyCase(), birth: '1960-04-02', fixedDate: '2024-03-31' };
  const l = lifeExpectancy({ sex: '男', basis: 'fixed', pick: 'published', rounding: 'floor' }, kase, { accidentDate: '2022-10-01' });
  assert.equal(l.ok, true);
  assert.equal(l.age, 63);
  assert.equal(l.table.year, 2022);
  assert.equal(l.ex, table(2022).male[63]);
  assert.equal(l.years, Math.floor(table(2022).male[63]));
  assert.equal(l.endAge, 63 + l.years);
  // 事故日を基準に・四捨五入
  const a = lifeExpectancy({ sex: '女', basis: 'accident', pick: 'year', rounding: 'round' }, kase, { accidentDate: '2022-10-01' });
  assert.equal(a.age, 62); assert.equal(a.table.year, 2022); assert.equal(a.years, Math.round(table(2022).female[62]));
  // 性別がない・手入力
  assert.equal(lifeExpectancy({ sex: '', basis: 'fixed' }, kase, {}).ok, false);
  const m = lifeExpectancy({ basis: 'manual', years: '35' }, kase, {});
  assert.deepEqual([m.ok, m.age, m.endAge], [true, 63, 98]);
});

const careCase = () => {
  const s = emptyState();
  Object.assign(s.basic, { accidentDate: '2021-06-01', endDate: '2025-06-30' });
  Object.assign(s.case, { birth: '1960-04-02', fixedDate: '2023-03-31' });
  s.detail.enabled = true;
  s.detail.bills = [{ hospital: 'A病院', ym: '2021-06', inDays: '', outDays: '12', amount: '100000', evidence: '', note: '' }, { hospital: 'A病院', ym: '2021-07', inDays: '', outDays: '8', amount: '80000', evidence: '', note: '' }];
  s.detail.tsukisoi = [{ label: '', price: '3300', count: '', reason: '', evidence: '甲5' }];
  s.detail.carePast = [{ label: '', unit: '日額', price: '8000', count: '', start: '2023-04-01', end: '2024-03-31', amount: '', reason: '', evidence: '' }];
  s.detail.careFuture = [{ label: '将来介護費（親族）', unit: '日額', price: '8000', endMode: 'age', endAge: '75', benefit: '', selfPay: false, reason: '', evidence: '' },
    { label: '将来介護費（職業）', unit: '月額', price: '300000', endMode: 'life', endAge: '', benefit: '100000', selfPay: false, reason: '', evidence: '' }];
  s.detail.life = { sex: '男', basis: 'fixed', pick: 'published', rounding: 'floor', years: '' };
  return s;
};

t('通院付添費：日額 × 付添日数（空なら通院日数）', () => {
  const s = careCase();
  let c = computeDetail(s.detail, s.case, { accidentDate: s.basic.accidentDate, rate: 0.03 });
  assert.deepEqual([c.tsukisoi[0].days, c.tsukisoi[0].amount], [20, 66000]);
  assert.match(c.tsukisoi[0].autoReason, /日額3,300円（赤い本令和8年版上巻23頁の基準）×20日/);
  s.detail.tsukisoi[0].count = '15';
  c = computeDetail(s.detail, s.case, { accidentDate: s.basic.accidentDate, rate: 0.03 });
  assert.deepEqual([c.tsukisoi[0].days, c.tsukisoi[0].amount], [15, 49500]);
  assert.match(c.tsukisoi[0].autoReason, /通院20日のうち付添い15日/);
});

t('既払介護費：日額 × 期間の日数／月額 × 月数／実費', () => {
  const s = careCase();
  let c = computeDetail(s.detail, s.case, { accidentDate: s.basic.accidentDate, rate: 0.03 });
  assert.deepEqual([c.carePast[0].count, c.carePast[0].amount], [366, 2928000]);
  s.detail.carePast = [{ ...s.detail.carePast[0], unit: '月額', price: '200000', count: '12' }, { ...s.detail.carePast[0], unit: '実費', amount: '123456' }];
  c = computeDetail(s.detail, s.case, { accidentDate: s.basic.accidentDate, rate: 0.03 });
  assert.deepEqual(c.carePast.map((x) => x.amount), [2400000, 123456]);
});

t('将来介護費：年額 × ライプニッツ係数（症状固定時基準）。始期は既払介護費の終期の年齢、2行目は前の行の終期から平均余命まで', () => {
  const s = careCase();
  const c = computeDetail(s.detail, s.case, { accidentDate: s.basic.accidentDate, rate: 0.03 });
  const [a, b] = c.careFuture;
  assert.equal(c.fixedAge, 62);
  assert.equal(c.life.table.year, 2021);                     // 令和5年3月31日に公表済みの最新は令和3年表
  assert.equal(a.startAge, 63);                              // 既払介護費の終期（令和6年3月31日）の年齢
  assert.equal(a.endAge, 75);
  assert.equal(a.coef, leibniz(0.03, 62, 63, 75));
  assert.equal(a.amount, Math.floor(8000 * 365 * a.coef));
  assert.equal(b.startAge, 75);
  assert.equal(b.endAge, 62 + Math.floor(table(2021).male[62]));
  assert.equal(b.amount, Math.floor(300000 * 12 * b.coef));
  assert.equal(b.benefitPV, Math.floor(100000 * 12 * b.coef));
  assert.equal(c.items.care, c.carePast[0].amount + a.amount + b.amount);
  assert.match(b.autoReason, /令和3年簡易生命表（62歳・男）/);
});

t('参考：月額 × 12 × 平均余命35年の係数（年5%）', () => {
  const d = { ...emptyDetail(), careFuture: [{ label: '', unit: '月額', price: '57650', endMode: 'life', endAge: '', benefit: '', selfPay: false, reason: '', evidence: '' }], life: { basis: 'manual', years: '35' } };
  const c = computeDetail(d, { ...emptyCase(), birth: '1970-01-01', fixedDate: '2019-12-31' }, { accidentDate: '2018-01-01', rate: 0.05 });
  assert.equal(c.careFuture[0].coef, 16.3742);
  assert.equal(c.careFuture[0].amount, Math.floor(57650 * 12 * 16.3742));
});

t('U12：案A は既払金だけ、案B は将来の給付見込みも介護保険の給付として控除する', () => {
  const s = careCase();
  s.payments = [{ date: '2024-03-31', type: 'kaigo_hoken', amount: '500000', application: '', note: '', niniKind: 'other' }];
  const a = run(s);
  assert.equal(a.ok, true);
  assert.ok(relevantIssueIds(s).has('U12'));
  const c = computeDetail(s.detail, s.case, { accidentDate: s.basic.accidentDate, rate: 0.03 });
  assert.equal(toInput(s, 'A').payments.length, 1);
  const inB = toInput(s, 'B');
  assert.equal(inB.payments.length, 2);
  assert.deepEqual([inB.payments[1].type, inB.payments[1].amount, inB.payments[1].date], ['kaigo_hoken', c.careBenefitPV, '2025-06-30']);
  s.options.U12 = 'B';
  const b = run(s);
  assert.equal(a.r.principal - b.r.principal, c.careBenefitPV);   // 過失相殺なし。介護費の範囲内で全額控除
  const row = a.compare.find((x) => x.id === 'U12');
  assert.deepEqual(row.results.map((x) => x.principal), [a.r.principal, b.r.principal]);
  // 給付見込みがなければ論点にならない
  s.detail.careFuture.forEach((x) => { x.benefit = ''; });
  assert.ok(!relevantIssueIds(s).has('U12'));
});

t('共通書式：通院付添費はその他の療養費の欄、既払介護費・将来介護費は介護費の欄に、計算式を理由として書く', () => {
  const s = careCase();
  s.detail.medicalOther = [{ label: '駐車場代', amount: '3000', reason: '', evidence: '' }];
  s.detail.care = [{ label: '介護用品', amount: '50000', reason: '', evidence: '' }];
  const v = run(s);
  const w = buildWrites(s, v, { side: 'plaintiff', override: true, remarks: true, writeCase: false, today: '2025-07-01' });
  const cells = Object.fromEntries(w.cells['損害額一覧表'].map((x) => [x.cell, x.value]));
  assert.equal(cells.E12, '通院付添費'); assert.equal(cells.F12, 66000); assert.match(cells.G12, /日額3,300円（赤い本令和8年版上巻23頁の基準）×20日/);
  assert.equal(cells.E13, '駐車場代');
  assert.equal(cells.E22, '介護費（既払）'); assert.equal(cells.F22, 2928000);
  assert.equal(cells.E23, '将来介護費（親族）'); assert.match(cells.G23, /ライプニッツ係数/);
  assert.equal(cells.E24, '将来介護費（職業）'); assert.match(cells.G24, /簡易生命表/);
  assert.equal(cells.E25, '介護用品');
  const sheets = buildListSheets(s, v, { today: '2025-07-01' });
  const flat = JSON.stringify(sheets);
  assert.ok(flat.includes('通院付添費') && flat.includes('将来介護費（職業）'));
});

t('共通書式：U12 案B の将来の給付見込みは、日付なしで「将来分」として書き、読み込みでは既払金にしない', () => {
  const s = careCase();
  s.payments = [{ date: '2024-03-31', type: 'kaigo_hoken', amount: '500000', application: '', note: '', niniKind: 'other' }];
  s.options.U12 = 'B';
  const v = run(s);
  const w = buildWrites(s, v, { side: 'plaintiff', override: true, remarks: true, writeCase: false, today: '2025-07-01' });
  const cells = Object.fromEntries(w.cells['損害額一覧表'].map((x) => [x.cell, x.value]));
  assert.equal(cells.E62, '介護保険 介護給付（将来分）');
  assert.match(cells.G62, /^将来の給付見込み/);
  const sheets = Object.fromEntries(Object.entries(w.cells).map(([k, list]) => [k, Object.fromEntries(list.map((x) => [x.cell, { v: x.value }]))]));
  const side = readSide(sheets, 'plaintiff', s.case, s.basic.accidentDate);
  assert.deepEqual(side.payments.filter((p) => p.type === 'kaigo_hoken').map((p) => [p.date, p.amount]), [['2024-03-31', 500000]]);
});

t('設例（介護費がある設例）：U12 案B では、職業介護の行の給付見込みを控除する', () => {
  const s = stateFromExample(EXAMPLES.find((e) => e.id === 'kyotsu-care'));
  assert.equal(run(s).r.principal, 99185020);
  s.options.U12 = 'B';
  // 給付見込み 150,000円 × 12 × 11.0264 ＝ 19,847,520円を、計算の基準日がないので症状固定日に、事故時に遡って控除（U6 案A）。
  // 自賠責の法定充当の遅延損害金：(128,442,063 − 4,400,000 − 19,847,520) × 3% × 681日 / 365 ＝ 5,832,039円（手計算）
  const b = run(s).r;
  assert.deepEqual([b.interestPaid, b.principal], [5832039, 78226582]);
});

t('保存した入力の読み直し・名前等を消した状態', () => {
  const s = careCase();
  const n = normalize(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(n.detail.careFuture, s.detail.careFuture);
  assert.deepEqual(n.detail.life, s.detail.life);
  const an = anonymize(s);
  assert.equal(an.detail.tsukisoi[0].evidence, '');
  // 古い保存データ（新しい欄がない）も読める
  const old = JSON.parse(JSON.stringify(s)); delete old.detail.tsukisoi; delete old.detail.careFuture; delete old.detail.life;
  const o = normalize(old);
  assert.deepEqual([o.detail.tsukisoi, o.detail.careFuture, o.detail.life.basis], [[], [], 'fixed']);
});

console.log(`care: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
