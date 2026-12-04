// 労働能力喪失率表（昭和32年7月2日基発第551号）のテスト
import assert from 'node:assert/strict';
import { lossRateOf, gradeFromSequelae, emptyCase } from '../site/js/app/detail.mjs';

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  NG  ', name); console.log(e.message); } };

t('1級から14級までの労働能力喪失率', () => {
  assert.deepEqual(Array.from({ length: 14 }, (_, i) => lossRateOf(i + 1)), [100, 100, 100, 92, 79, 67, 56, 45, 35, 27, 20, 14, 9, 5]);
  assert.equal(lossRateOf(''), null); assert.equal(lossRateOf(15), null);
});

t('後遺障害の欄から等級を読む（主張する等級、「自賠責認定と同じ」なら認定。複数あれば最も重い等級）', () => {
  const k = (seq) => ({ ...emptyCase(), sequelae: seq });
  assert.equal(gradeFromSequelae(k([{ part: '頚部', jibai: '別表第二 14級9号', claim: '', same: true }])), 14);
  assert.equal(gradeFromSequelae(k([{ part: '頚部', jibai: '非該当', claim: '12級13号', same: false }])), 12);
  assert.equal(gradeFromSequelae(k([{ part: 'A', jibai: '１４級９号', claim: '', same: true }, { part: 'B', jibai: '', claim: '併合11級', same: false }])), 11);
  assert.equal(gradeFromSequelae(k([])), null);
});

console.log(`lossrate: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
