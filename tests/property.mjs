// 物損（経済的全損・評価損・休車損・車両保険金の代位）のテスト
//   数値は東京地判平成29年10月19日（金判1552号55頁）と、その上告審の東京高判平成30年4月25日（金判1552号51頁）の事案による
import assert from 'node:assert/strict';
import { computeProperty, emptyProperty, floorPct, hasProperty, propertyOf, propertyInUse } from '../site/js/app/property.mjs';
import { emptyState, normalize } from '../site/js/app/model.mjs';

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  NG  ', name); console.log(e.message); } };

// 被控訴人会社側：修理費 87万8850円、休車損 日額2万9497円×4日、過失3割、車両保険金 77万8850円（免責10万円）
const company = () => {
  const p = emptyProperty();
  p.repair.amount = '878850';
  p.kyusha.daily = '29497'; p.kyusha.days = '4';
  p.insurance.paid = '778850'; p.insurance.deductible = '100000';
  return p;
};

t('車両保険の対象を車両損害に限る（U13 案A：東京地判平成29年10月19日）', () => {
  const c = computeProperty(company(), { negligencePercent: '30', u13: 'A' });
  assert.equal(c.subtotal, 996838);
  assert.equal(c.negligence, 299051);
  assert.equal(c.afterNeg, 697787);
  assert.equal(c.insurance.coveredTotal, 878850);
  assert.equal(c.insurance.subrogation, 515195);   // 保険会社の代位取得額
  assert.equal(c.deducted, 182592);                // 被保険者が請求できる額（免責10万円＋休車損の過失相殺後 8万2592円）
});

t('車両保険の対象を物損全体とする（U13 案B：東京高判平成30年4月25日）', () => {
  const c = computeProperty(company(), { negligencePercent: '30', u13: 'B' });
  assert.equal(c.insurance.coveredTotal, 996838);
  assert.equal(c.insurance.coveredFault, 299051);
  assert.equal(c.insurance.subrogation, 479799);
  assert.equal(c.deducted, 217988);                // 免責10万円＋休車損 11万7988円
});

t('行ごとの印で対象を変える（案A でも休車損に印を付ければ案B と同じ）', () => {
  const p = company(); p.kyusha.cover = 'yes';
  assert.equal(computeProperty(p, { negligencePercent: '30', u13: 'A' }).insurance.subrogation, 479799);
  const q = company(); q.kyusha.cover = 'no';
  assert.equal(computeProperty(q, { negligencePercent: '30', u13: 'B' }).insurance.subrogation, 515195);
});

t('経済的全損と車両保険（控訴人側：修理費141万3212円＞時価35万円＋買替諸費用6万0550円、過失7割、保険金28万9200円）', () => {
  const p = emptyProperty();
  p.repair.amount = '1413212';
  p.totalLoss.market = '350000'; p.totalLoss.buyCost = '60550';
  p.insurance.paid = '289200';
  const c = computeProperty(p, { negligencePercent: '70', u13: 'A' });
  assert.equal(c.judge.totalLoss, true);
  assert.equal(c.rows.find((r) => r.key === 'repair').amount, 0);
  assert.deepEqual(c.rows.filter((r) => r.amount).map((r) => [r.label, r.amount, r.row]), [['買換差額', 350000, 81], ['登録手続関係費', 60550, 82]]);
  assert.equal(c.subtotal, 410550);
  assert.equal(c.negligence, 287385);
  assert.equal(c.insurance.subrogation, 1815);     // 保険会社の代位取得額
  assert.equal(c.deducted, 121350);                // 被保険者が請求できる額
});

t('経済的全損の判定を手で決める・売却代金を差し引く', () => {
  const p = emptyProperty();
  p.repair.amount = '500000'; p.totalLoss.market = '600000'; p.totalLoss.salvage = '50000'; p.totalLoss.buyCost = '30000';
  assert.equal(computeProperty(p).judge.totalLoss, false);
  p.totalLoss.mode = 'yes';
  const c = computeProperty(p);
  assert.equal(c.judge.totalLoss, true);
  assert.equal(c.subtotal, 550000 + 30000);
  p.totalLoss.mode = 'no'; p.repair.amount = '900000';
  assert.equal(computeProperty(p).subtotal, 900000);
});

t('評価損（修理費に対する割合）・代車費用・相手方の保険金', () => {
  const p = emptyProperty();
  p.repair.amount = '1000001'; p.hyoka.percent = '30';
  p.rental.daily = '8000'; p.rental.days = '10';
  p.paid.push({ label: '被告の対物賠償保険金', amount: '500000', date: '', note: '' });
  const c = computeProperty(p, { negligencePercent: '' });
  const hy = c.rows.find((r) => r.key === 'hyoka');
  assert.equal(hy.amount, 300000);   // 円未満切り捨て
  assert.equal(hy.row, 81);
  assert.match(hy.reason, /×30%/);
  assert.equal(c.rows.find((r) => r.key === 'rental').amount, 80000);
  assert.equal(c.subtotal, 1380001);
  assert.equal(c.deducted, 880001);
});

t('免責額は差額説のなかで被保険者が回収する（過失がなければ免責額だけが残る）', () => {
  const p = emptyProperty();
  p.repair.amount = '1000000'; p.insurance.paid = '950000'; p.insurance.deductible = '50000';
  const c = computeProperty(p, { negligencePercent: '0' });
  assert.equal(c.insurance.subrogation, 950000);
  assert.equal(c.deducted, 50000);
  const c2 = computeProperty(p, { negligencePercent: '30' });
  assert.equal(c2.deducted, 50000);    // min(70万, 5万)
  assert.equal(c2.insurance.subrogation, 650000);
});

t('保険金が過失割合分に足りなければ代位は生じない', () => {
  const p = emptyProperty();
  p.repair.amount = '1000000'; p.insurance.paid = '200000';
  const c = computeProperty(p, { negligencePercent: '30' });
  assert.equal(c.insurance.subrogation, 0);
  assert.equal(c.deducted, 700000);
});

t('端数と入力の有無', () => {
  assert.equal(floorPct(410550, 70), 287385);
  assert.equal(floorPct(996838, 30), 299051);
  assert.equal(floorPct(100, 33.3), 33);
  assert.equal(hasProperty(emptyProperty()), false);
  const p = emptyProperty(); p.repair.amount = '1';
  assert.equal(hasProperty(p), true);
});

t('費目ごとの金額と共通書式に沿った入力（費目ごとに、共通書式に沿った入力があればそれを使う）', () => {
  const s = emptyState();
  s.basic.negligencePercent = '30';
  s.propertyDamages = [
    { kind: 'repair', label: '見積', amount: '878850', cover: '' },
    { kind: 'kyusha', label: '4日分', amount: '117988', cover: '' },
    { kind: 'rental', label: '', amount: '50000', cover: 'yes' },
  ];
  s.property.insurance.paid = '778850';
  assert.equal(propertyInUse(s), true);
  // 費目ごとの金額だけ（案A：修理費と、印を付けた代車費用が対象）
  let c = propertyOf(s);
  assert.equal(c.subtotal, 1046838);
  assert.deepEqual(c.rows.filter((r) => r.amount).map((r) => [r.label, r.row, r.src]), [['車両修理費', 78, 'simple'], ['代車費用', 80, 'simple'], ['休車損', 81, 'simple']]);
  assert.equal(c.insurance.coveredTotal, 928850);
  // 共通書式に沿った入力に休車損があれば、そちらを使う（入力を使う設定のときだけ）
  s.property.kyusha.daily = '30000'; s.property.kyusha.days = '4';
  assert.equal(propertyOf(s).subtotal, 1046838);
  s.property.enabled = true;
  c = propertyOf(s);
  assert.equal(c.subtotal, 878850 + 50000 + 120000);
  assert.ok(c.covered.has('kyusha') && !c.covered.has('repair'));
  // 共通書式に沿った入力で経済的全損なら、費目ごとの修理費は使わない
  Object.assign(s.property.repair, { amount: '1500000' }); Object.assign(s.property.totalLoss, { market: '400000', buyCost: '50000' });
  c = propertyOf(s);
  assert.deepEqual(c.rows.filter((r) => r.amount).map((r) => r.label), ['代車費用', '買換差額', '登録手続関係費', '休車損']);
  // 保存データ：前の版（物損の入れ方の欄がない）は共通書式に沿った入力を使う
  assert.equal(normalize({ property: { repair: { amount: '1' } } }).property.enabled, true);
  assert.equal(normalize({}).property.enabled, false);
  assert.equal(normalize({ propertyDamages: [{ kind: 'zzz', amount: '5', cover: 'x' }] }).propertyDamages[0].kind, 'extra');
});

console.log(`property: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
