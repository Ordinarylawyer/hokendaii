// 赤い本（令和8年版 上巻）の基準のテスト。値は同書の表から写したもの（別表I 219頁・別表II 220頁ほか）
import assert from 'node:assert/strict';
import { akaiCell, akaiInjury, akaiSequela, akaiLossEnd, AKAI, emptyCase } from '../site/js/app/detail.mjs';
import { DATA } from '../site/js/data.mjs';

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  NG  ', name); console.log(e.message); } };

t('別表I：表の見方の例（入院3か月145万円・通院3か月73万円・入院3か月通院3か月188万円・入院16か月346万円）', () => {
  assert.deepEqual([akaiCell('I', 3, 0), akaiCell('I', 0, 3), akaiCell('I', 3, 3), akaiCell('I', 16, 0)], [145, 73, 188, 346]);
});

t('別表I・II：表の並び（月数が増えると金額も増える）と記載の範囲', () => {
  for (const id of ['I', 'II']) {
    const tb = AKAI.tables[id];
    assert.equal(tb.inpatientOnly.length, 15);
    tb.byOutpatient.forEach((row, j) => assert.equal(row.length, j < 5 ? 16 : 21 - (j + 1)));
    for (let j = 0; j <= 15; j++) for (let i = 0; i <= 15; i++) {
      if (i < 15) assert.ok(akaiCell(id, i + 1, j) > akaiCell(id, i, j), `${id} 入院${i}→${i + 1} 通院${j}`);
      if (j < 15) assert.ok(akaiCell(id, i, j + 1) > akaiCell(id, i, j), `${id} 入院${i} 通院${j}→${j + 1}`);
    }
  }
  // 別表II の端（入院15月 228万円、通院1月入院15月 229万円、通院15月 122万円）
  assert.deepEqual([akaiCell('II', 15, 0), akaiCell('II', 15, 1), akaiCell('II', 0, 15)], [228, 229, 122]);
});

t('表に記載のない範囲：1月につき「15月の基準額 − 14月の基準額」を加える', () => {
  assert.equal(akaiCell('I', 14, 7), Math.max(344 + 6, 346 + 2));   // 入院13月通院7月（344万円）＋6、入院14月通院6月（346万円）＋2
  assert.equal(akaiCell('I', 1, 16), 191 + 2);     // 通院16月は通院15月の行に、通院のみの差（164 − 162）を加える
  assert.equal(akaiCell('I', 9, 12), Math.max(326 + 6, 332 + 2));   // 入院9月通院12月（記載なし）
  assert.equal(akaiCell('II', 17, 0), 228 + 2 * 5);
});

t('入通院慰謝料：月に満たない日数は日割り、長期通院の目安、増額', () => {
  const a = akaiInjury({ table: 'I', inDays: '', outDays: '100' });
  assert.equal(a.base, Math.floor((73 + (90 - 73) * 10 / 30) * 10000));   // 通院3月10日
  const b = akaiInjury({ table: 'I', inDays: '45', outDays: '90', up: '20' });
  const v = 115 * 0.5 + 154 * 0.5;   // 入院1.5月・通院3月：入院1月通院3月 115万円と入院2月通院3月 154万円の中間
  assert.equal(b.base, Math.floor(v * 10000));
  assert.equal(b.amount, Math.floor(b.base * 1.2));
  const c = akaiInjury({ table: 'II', inDays: '', outDays: '300', visits: '40', long: true });
  assert.equal(c.outDays, 120); assert.equal(c.base, 670000);              // 実通院40日 × 3 ＝ 120日（4月）、別表II 通院4月 67万円
  assert.match(c.text, /^赤い本令和8年版上巻220頁の別表II、通院4月（実通院40日×3）/);
  assert.equal(akaiInjury({ table: 'I', inDays: '', outDays: '' }).ok, false);
});

t('後遺障害慰謝料・死亡慰謝料・そのほかの基準', () => {
  assert.deepEqual([1, 7, 12, 14].map((g) => akaiSequela(g).amount), [28000000, 10000000, 2900000, 1100000]);
  assert.equal(akaiSequela(15), null);
  const s = AKAI.standards;
  assert.deepEqual([s.hospCare.daily, s.tsukisoi.daily, s.careFuture.daily, s.hospMisc.daily, s.funeral.cap], [6500, 3300, 8000, 1500, 1500000]);
  assert.deepEqual(s.death.items.map((x) => x.slice(1)), [[28000000, 28000000], [25000000, 25000000], [20000000, 25000000]]);
  assert.equal(DATA.akaiHon.meta.edition, '令和8年版（2026）上巻');
});

t('逸失利益の終期の目安：原則67歳。67歳を超えるとき・67歳までの年数が平均余命の2分の1より短いときは平均余命の2分の1', () => {
  const k = { ...emptyCase(), birth: '1980-01-01', fixedDate: '2024-03-31' };
  assert.equal(akaiLossEnd({}, k, {}).endAge, 67);                         // 平均余命の設定がなければ67歳（比べるには設定が要る旨を書く）
  assert.equal(akaiLossEnd({ sex: '男' }, k, {}).endAge, 67);              // 44歳：67歳までの23年 ≥ 平均余命の2分の1
  // 60歳：67歳までの7年が平均余命（令和4年表・男60歳）の2分の1より短いので、平均余命の2分の1
  const k60 = { ...emptyCase(), birth: '1964-01-01', fixedDate: '2024-03-31' };
  const ex60 = DATA.lifeTables.tables.find((x) => x.year === 2022).male[60];
  const r60 = akaiLossEnd({ sex: '男', rounding: 'floor' }, k60, {});
  assert.equal(r60.endAge, 60 + Math.floor(ex60 / 2));
  assert.match(r60.text, /67歳までの7年が平均余命.*より短い/);
  const old = { ...emptyCase(), birth: '1950-01-01', fixedDate: '2024-03-31' };   // 症状固定時74歳。令和4年簡易生命表（男74歳）12.72年の2分の1
  const r = akaiLossEnd({ sex: '男', rounding: 'floor' }, old, {});
  const ex = DATA.lifeTables.tables.find((x) => x.year === 2022).male[74];
  assert.equal(r.endAge, 74 + Math.floor(ex / 2));
  assert.equal(akaiLossEnd({ sex: '' }, old, {}).ok, false);
  assert.equal(akaiLossEnd({ basis: 'manual', years: '13' }, old, {}).endAge, 74 + 6);
});

console.log(`akai: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
