// 計算エンジンの検証：判例の数字を 1 円単位で再現する（node tests/engine.mjs）
import assert from 'node:assert/strict';
import { compute, interest, allocateJibaiCap, allocateFund } from '../site/js/engine/engine.mjs';
let ok = 0;
const check = (name, fn) => { fn(); ok++; console.log(`OK  ${name}`); };

check('最判平成22年9月13日（調査官解説 注2・判タ1337号の計算過程）', () => {
  const r = compute({
    accidentDate: '2002-03-06', rate: 0.05,
    damages: [{ item: '逸失利益等', group: 'negative', amount: 80000000 },
              { item: 'その他', group: 'medical', amount: 98731606 - 80000000 }],
    payments: [
      { date: '2005-03-30', type: 'nini', amount: 13316613, application: 'principal_waive' },
      { date: '2005-03-30', type: 'social_unspecified', amount: 18884263 },   // 療養給付・休業給付
      { date: '2005-03-30', type: 'pension', amount: 3923327 },       // 障害基礎・障害厚生年金（自賠責前）
      { date: '2005-03-31', type: 'jibai', amount: 22190000, application: 'legal' },
      { date: '2005-06-01', type: 'pension', amount: 7761687 },       // 自賠責後の年金（支給確定分を含む）
    ],
  }, { dayCount: 'days_excl' });
  assert.equal(r.interestPaid, 9614095);
  const afterJibai = r.log.find((l) => l.step === '弁済（法定充当）').principal;
  assert.equal(afterJibai, 50031498);
  assert.equal(r.principal, 42269811);
});

check('最判平成24年2月20日（人傷・裁判基準差額説）', () => {
  const r = compute({
    accidentDate: '2005-05-01', rate: 0.05, negligence: 0.10,
    damages: [{ item: '損害', group: 'negative', amount: 78282219 }],
    payments: [
      { date: '2006-01-01', type: 'nini', amount: 1239297, application: 'principal_waive' },  // 共済組合
      { date: '2006-01-01', type: 'nini', amount: 7930904, application: 'principal_waive' },  // 保有者
      { date: '2007-10-25', type: 'jinsho', amount: 58246898 },
    ],
  });
  assert.equal(r.afterNegligence, 70453997);
  assert.equal(r.subrogation.find((s) => s.payer === '人身傷害保険').amount, 50418676);
  assert.equal(r.principal, 10865120);
  // 残元本6128万3796円に対する事故日から保険金支払日までの遅延損害金（判決は2人分で762万2696円）
  assert.equal(interest(61283796, 0.05, '2005-05-01', '2007-10-25', 'years_plus_days_incl'), 7622696);
});

check('最判令和7年7月4日（素因減額と人傷の代位）', () => {
  const r = compute({
    accidentDate: '2018-05-01', rate: 0.05, predisposition: 0.30, negligence: 0.20, predispositionClause: true,
    damages: [{ item: '人的損害', group: 'negative', amount: 9412961 }],
    payments: [
      { date: '2019-02-01', type: 'nini', amount: 800000, application: 'principal_waive' },
      { date: '2020-01-01', type: 'jinsho', amount: 6663789 },
    ],
  });
  assert.equal(r.afterPredisposition, 6589073);
  assert.equal(r.afterNegligence, 5271258);
  assert.equal(r.subrogation[0].range, 5345974);
  assert.equal(r.principal, 0);
});

check('控除前相殺と控除後相殺（U2）の差', () => {
  const base = {
    accidentDate: '2024-04-01', rate: 0.03, negligence: 0.30,
    damages: [{ item: '治療費', group: 'medical', amount: 1000000 },
              { item: '慰謝料', group: 'solatium', amount: 1000000 }],
    payments: [{ date: '2024-06-01', type: 'kenpo_ryoyo', amount: 700000 }],
  };
  const a = compute(base, { U2: 'A' });   // 控除前相殺：140万 − 70万（治療費は70万が上限）
  const b = compute(base, { U2: 'B' });   // 控除後相殺：(100万 − 70万)×0.7 ＋ 70万
  assert.equal(a.principal, 700000);
  assert.equal(b.principal, 910000);
});

check('費目拘束：給付が費目の残額を超えた分は他費目に回さない', () => {
  const r = compute({
    accidentDate: '2024-04-01', rate: 0.03, negligence: 0.50,
    damages: [{ item: '休業損害', group: 'negative', amount: 1000000 },
              { item: '慰謝料', group: 'solatium', amount: 1000000 }],
    payments: [{ date: '2024-06-01', type: 'rosai_kyugyo', amount: 800000 }],
  });
  assert.equal(r.principal, 500000);              // 休業損害50万は0、慰謝料50万は残る
  assert.equal(r.subrogation[0].amount, 500000);  // 国の代位も50万で頭打ち
  assert.equal(r.subrogation[0].discarded, 300000);
});

check('最判令和4年3月24日（人傷一括払い後の自賠責回収）', () => {
  const r = compute({
    accidentDate: '2017-04-25', rate: 0.05, negligence: 0.30,
    damages: [{ item: '損害（弁護士費用を除く）', group: 'negative', amount: 3411398 }],
    payments: [
      { date: '2017-06-30', type: 'nini', amount: 238237, application: 'principal_waive' }, // 対人賠償保険金
      { date: '2018-03-12', type: 'jibai', amount: 750000, application: 'legal' },          // 自賠責（後遺障害）
      { date: '2018-05-15', type: 'jinsho', amount: 146683 },
      { date: '2018-05-30', type: 'jinsho', amount: 963498 },
      { date: '2018-07-01', type: 'jinsho_jibai_recovery', amount: 835110 },                // 人傷社が自賠責から回収
    ],
    endDate: '2018-05-30',
  }, { dayCount: 'accident_incl', attorneyAmount: 140000 });
  assert.equal(r.afterNegligence, 2387979);
  assert.equal(r.jinsho.subrogationRange, 86762);
  assert.equal(r.principal, 1407804);           // 判決：うち140万7804円に対する平成30年5月31日から
  assert.equal(r.unpaidInterest, 16174);        // 人傷保険金支払日までの未払遅延損害金
  assert.equal(r.principal + r.attorney + r.unpaidInterest, 1563978);  // 判決主文の156万3978円
  // 人傷社の求償額（U8）
  assert.equal(r.jinsho.insurerClaim.A, 86762);
  assert.equal(r.jinsho.insurerClaim.B, 0);
});

check('自賠責の保険金額の中での被害者優先の配分（平成30年判決）', () => {
  const a = allocateJibaiCap({ limit: 1200000, victimClaim: 800000, insurerClaims: [{ payer: '国（労災）', amount: 600000 }] });
  assert.equal(a.victim, 800000);
  assert.equal(a.insurers[0].paid, 400000);
  const b = allocateJibaiCap({ limit: 1200000, alreadyPaid: 300000, victimClaim: 1000000, insurerClaims: [{ payer: '国', amount: 500000 }] });
  assert.equal(b.victim, 900000);
  assert.equal(b.insurers[0].paid, 0);
});

const r5 = (damage, jinsho12, jinsho3) => compute({
  accidentDate: '2016-05-02', rate: 0.05, negligence: 0.30, jinshoLimit: jinsho12,
  damages: [{ item: '相続した損害＋固有の損害（相続分による按分はアプリ外）', group: 'negative', amount: damage }],
  payments: [
    { date: '2016-12-28', type: 'jinsho', amount: jinsho12 },           // 本件支払金1・2（人傷保険金額相当）
    { date: '2017-11-17', type: 'jinsho', amount: jinsho3 },            // 本件支払金3（人傷保険金額を超える）
  ],
}, { dayCount: 'accident_incl_leap', rounding: 'floor' });

check('最判令和5年10月16日（人傷保険金額を超える追加払い）上告人X1', () => {
  const r = r5(44926406, 15000000, 15000000);
  assert.equal(r.afterNegligence, 31448484);
  assert.equal(r.jinsho.subrogationRange, 1522078);
  const legal = r.log.find((l) => l.step === '弁済（法定充当）');
  assert.equal(legal.toInterest, 1035394 + 1328206);   // 判決：103万5394円＋132万8206円
  assert.equal(r.principal, 17290006);                  // 判決：1729万0006円
});

check('最判令和5年10月16日 上告人X2', () => {
  const r = r5(14808802, 5000000, 5000000);
  assert.equal(r.afterNegligence, 10366161);
  assert.equal(r.jinsho.subrogationRange, 557359);
  assert.equal(r.principal, 5585430);                   // 判決：558万5430円
});

check('法定充当の弁済額が既発生の遅延損害金に満たない場合', () => {
  const r = compute({
    accidentDate: '2020-04-01', rate: 0.03,
    damages: [{ item: '損害', group: 'negative', amount: 10000000 }],
    payments: [{ date: '2021-03-31', type: 'nini', amount: 100000, application: 'legal' },
               { date: '2022-03-31', type: 'jibai', amount: 1000000, application: 'legal' }],
  });
  const first = interest(10000000, 0.03, '2020-04-01', '2021-03-31');   // 約29万9178円
  const second = interest(10000000, 0.03, '2021-03-31', '2022-03-31');  // 元本は減っていない
  const [p1, p2] = r.log.filter((l) => l.step === '弁済（法定充当）');
  assert.equal(p1.toPrincipal, 0);
  assert.equal(p2.toInterest, first - 100000 + second);
  assert.equal(r.principal, 10000000 - (1000000 - (first - 100000 + second)));
});

check('支払原資が足りないときの配分（U3）', () => {
  const a = allocateFund({ fund: 600000, victimClaim: 600000, insurerClaims: [{ payer: '健保', amount: 400000 }], mode: 'A' });
  assert.equal(a.victim, 360000); assert.equal(a.insurers[0].paid, 240000);
  const b = allocateFund({ fund: 600000, victimClaim: 600000, insurerClaims: [{ payer: '健保', amount: 400000 }], mode: 'B' });
  assert.equal(b.victim, 600000); assert.equal(b.insurers[0].paid, 0);
});

check('U10：労災の療養給付が療養関連の積極損害にも及ぶか', () => {
  const base = {
    accidentDate: '2024-04-01', rate: 0.03, negligence: 0.20,
    damages: [{ item: '治療費', group: 'medical', amount: 1000000 },
              { item: '通院交通費', group: 'medical_other', amount: 100000 },
              { item: '慰謝料', group: 'solatium', amount: 1000000 }],
    payments: [{ date: '2024-06-01', type: 'rosai_ryoyo', amount: 1000000 }],
  };
  assert.equal(compute(base, { U10: 'A' }).principal, 80000 + 800000);   // 治療費 80万だけから引く
  assert.equal(compute(base, { U10: 'B' }).principal, 800000);           // 交通費 8万からも引く
});

check('U1：労災の休業給付を逸失利益から引くか', () => {
  const base = {
    accidentDate: '2024-04-01', rate: 0.03, negligence: 0.50,
    damages: [{ item: '休業損害', group: 'kyugyo', amount: 1000000 },
              { item: '逸失利益', group: 'ippitsu', amount: 2000000 }],
    payments: [{ date: '2024-06-01', type: 'rosai_kyugyo', amount: 800000 }],
  };
  assert.equal(compute(base, { U1: 'A' }).principal, 1500000 - 800000);  // 消極損害全体から引く
  assert.equal(compute(base, { U1: 'B' }).principal, 1500000 - 500000);  // 休業損害 50万が上限
});

console.log(`\n${ok} 件すべて一致`);
