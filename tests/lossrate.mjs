// 労働能力喪失率表（昭和32年7月2日基発第551号）のテスト
import assert from 'node:assert/strict';
import { lossRateOf, gradeFromSequelae, emptyCase, mergeGrades, parseGrade, gradeText, adoptedGrade, migrateSequela } from '../site/js/app/detail.mjs';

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

t('等級の読み取りと書き方', () => {
  assert.deepEqual(parseGrade('14級9号'), { code: 'II-14', no: '9' });
  assert.deepEqual(parseGrade('別表第一 2級1号'), { code: 'I-2', no: '1' });
  assert.deepEqual(parseGrade('別表第二第１２級１３号'), { code: 'II-12', no: '13' });
  assert.deepEqual(parseGrade('併合11級'), { code: 'II-11', no: '' });
  assert.deepEqual(parseGrade('非該当'), { code: 'none', no: '' });
  assert.equal(parseGrade('相当'), null);
  assert.deepEqual([gradeText('II-14', '9'), gradeText('I-2', '1'), gradeText('II-10', ''), gradeText('none', '')], ['14級9号', '別表第一 2級1号', '10級', '非該当']);
  // 読めない文字は部位・内容の後ろに残す
  assert.equal(migrateSequela({ part: '左膝', jibai: '相当', claim: '' }).part, '左膝（自賠責：相当）');
});

t('併合（自賠法施行令2条1項3号ロ〜ホ）', () => {
  const m = (...g) => mergeGrades(g.map((x) => (typeof x === 'number' ? `II-${x}` : x)));
  assert.equal(m(5, 5).code, 'II-2');     // ロ：5級以上が二以上 → 3級上位
  assert.equal(m(2, 3).code, 'II-1');     // ロ：1級が上限
  assert.equal(m(4, 7).code, 'II-2');     // ハ：8級以上が二以上 → 2級上位
  assert.equal(m(9, 13).code, 'II-8');    // ニ：13級以上が二以上 → 1級上位
  assert.equal(m(12, 14).code, 'II-12');  // ホ：重い方の等級
  assert.equal(m(14, 14, 14).code, 'II-14');
  assert.equal(m(10, 12, 14).code, 'II-9');   // 二番目に重いもの（12級）で判断：ニ
  assert.equal(m(14).merged, false);
  assert.equal(m('I-2', 5).code, 'I-2');  // 別表第一があればその等級
  assert.equal(m('none', ''), null);
  assert.match(m(9, 13).text, /^併合8級（9級・13級。自賠法施行令2条1項3号ニ/);
});

t('採用する等級：自動（併合）か、選んだ等級', () => {
  const k = { ...emptyCase(), sequelae: [
    { part: 'A', jibaiCode: 'II-12', jibaiNo: '13', same: true, claimCode: '', claimNo: '' },
    { part: 'B', jibaiCode: 'II-14', jibaiNo: '9', same: false, claimCode: 'II-12', claimNo: '13' },
  ] };
  assert.equal(adoptedGrade(k).code, 'II-11');   // 12級・12級 → ニで11級
  assert.equal(gradeFromSequelae(k), 11);
  assert.equal(gradeFromSequelae({ ...k, sequelaeGrade: 'II-12' }), 12);
});

console.log(`lossrate: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
