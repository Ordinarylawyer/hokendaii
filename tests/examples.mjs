// 画面の設例（site/js/app/examples.mjs）を、画面と同じ手順（model.mjs の run）で計算し、期待値と合うか確かめる
import assert from 'node:assert/strict';
import { EXAMPLES } from '../site/js/app/examples.mjs';
import { run, stateFromExample, anonymize, normalize } from '../site/js/app/model.mjs';

// 架空の設例の期待値（手計算で確かめた値）
const FICTIONAL = { afterNegligence: 12120000, interestPaid: 357497, principal: 5297497, unpaidInterest: 185484, attorney: 529749 };

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  NG  ', name); console.log(e.message); } };

for (const ex of EXAMPLES) {
  t(`設例：${ex.title}`, () => {
    const v = run(stateFromExample(ex));
    assert.ok(v.ok, v.errors && v.errors.join(' '));
    const exp = ex.expect || FICTIONAL;
    const got = { ...v.r, victimTotal: v.victimTotal, jinshoRange: v.r.jinsho?.subrogationRange };
    for (const [k, val] of Object.entries(exp)) assert.equal(got[k], val, `${k}`);
  });
}
t('名前等を消した JSON に、名前・メモが残らない', () => {
  const s = stateFromExample(EXAMPLES[1]);
  s.meta.memo = '甲野太郎の件'; s.damages[0].label = '甲野'; s.payments[0].note = '乙山';
  const a = JSON.stringify(anonymize(s));
  assert.ok(!/甲野|乙山|平成22年/.test(a));
  assert.equal(run(normalize(JSON.parse(a))).r.principal, run(s).r.principal);
});
t('知らない欄・種類のある JSON を読み込んでも壊れない', () => {
  const s = normalize({ basic: { accidentDate: '2024-01-01', evil: '<script>' }, damages: [{ group: 'x', amount: '100' }], payments: [{ type: 'zzz', amount: '1', date: '2024-02-01' }] });
  assert.equal(s.damages[0].group, 'other');
  assert.equal(s.payments[0].type, 'non_deductible');
  assert.ok(!('evil' in s.basic));
});
console.log(`examples: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
