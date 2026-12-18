// 画面の設例（site/js/app/examples.mjs）を、画面と同じ手順（model.mjs の run）で計算し、期待値と合うか確かめる
import assert from 'node:assert/strict';
import { EXAMPLES } from '../site/js/app/examples.mjs';
import { propertyOf } from '../site/js/app/property.mjs';
import { formulaText, orderFlow, waterfall } from '../site/js/app/charts.mjs';
import { shubunText, plaintiffClaims, run, stateFromExample, anonymize, normalize, relevantIssueIds, emptyState } from '../site/js/app/model.mjs';

// 架空の設例の期待値（手計算で確かめた値。U10 は初期値の案B：療養給付は治療費と通院交通費等の療養関連費から引く）
// 手計算：過失相殺後 1212万円 − 労災（療養 156万円・休業 144万円）− 任意保険 50万円（元本充当＋免除）＝ 862万円。
//   自賠責 224万円は 862万円 × 3% × 477日 / 365 ＝ 337,951円に先に充て、残りを元本に。労災の障害給付 156万円を引いて 5,157,951円
const FICTIONAL = { afterNegligence: 12120000, interestPaid: 337951, principal: 5157951, unpaidInterest: 180598, attorney: 515795 };

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  NG  ', name); console.log(e.message); } };

for (const ex of EXAMPLES) {
  t(`設例：${ex.title}`, () => {
    const v = run(stateFromExample(ex));
    assert.ok(v.ok, v.errors && v.errors.join(' '));
    const exp = ex.expect || FICTIONAL;
    const got = { ...v.r, victimTotal: v.victimTotal, jinshoRange: v.r.jinsho?.subrogationRange };
    for (const [k, val] of Object.entries(exp)) assert.equal(got[k], val, `${k}`);
    if (ex.expectHeirs) assert.deepEqual(v.death.heirs.map((x) => x.view.r.principal), ex.expectHeirs, '相続人ごとの残元本');
    if (ex.expectProperty) {
      const pc = propertyOf(stateFromExample(ex));
      const gp = { subtotal: pc.subtotal, afterNeg: pc.afterNeg, subrogation: pc.insurance.subrogation, deducted: pc.deducted, total: pc.total };
      for (const [k, val] of Object.entries(ex.expectProperty)) assert.equal(gp[k], val, `物損 ${k}`);
    }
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
t('事例に関係する未解決の論点だけを選ぶ', () => {
  const ids = (ex) => [...relevantIssueIds(stateFromExample(EXAMPLES.find((e) => e.id === ex)))].sort().join(',');
  assert.equal(ids('fictional'), 'U1,U10,U11,U3');
  assert.equal(ids('H22-09-13'), 'U11');                     // 年金はあるが過失相殺・素因減額がない
  assert.equal(ids('R04-03-24'), 'U11,U4,U5,U8');
  const s = emptyState();
  s.basic.negligencePercent = '20';
  s.payments = [{ date: '2024-05-01', type: 'kenpo_ryoyo', amount: '100000', application: '', note: '' },
                { date: '2024-05-01', type: 'pension_izoku', amount: '100000', application: '', note: '' },
                { date: '2024-05-01', type: 'jinsho', amount: '100000', application: '', note: '' }];
  assert.equal([...relevantIssueIds(s)].sort().join(','), 'U11,U2,U4,U5,U6,U7,U9');
  s.basic.negligencePercent = '';
  assert.ok(!relevantIssueIds(s).has('U2') && !relevantIssueIds(s).has('U9'));
});
t('健保の控除前相殺（U2 案A）と控除後相殺（案B）', () => {
  const s = stateFromExample(EXAMPLES.find((e) => e.id === 'common-kenpo'));
  assert.equal(run(s).r.principal, 722000);              // (246万 × 0.7) − 70万 − 30万
  s.options.U2 = 'B';
  assert.equal(run(s).r.principal, 932000);              // 70万 × 0.7 だけ引く
});
t('遺族年金を減額の前に控除（U9 案A）と後に控除（案B）。自賠責が先に払われていても年金は逸失利益から引ける', () => {
  const s = stateFromExample(EXAMPLES.find((e) => e.id === 'common-death'));
  assert.equal(run(s).r.principal, 13899528 - 1920000);  // 240万 × 0.8
  s.options.U9 = 'B';
  assert.equal(run(s).r.principal, 13899528 - 2400000);
});
t('最判令和8年12月18日：障害年金は、給付額のうち第三者の過失割合・減額しない部分の割合に相当する額を控除する（U9 案A）', () => {
  const s = stateFromExample(EXAMPLES.find((e) => e.id === 'R08-12-18'));
  assert.equal(s.options.U9, 'A');
  assert.equal(run(s).r.principal, 15184946 - Math.round(4861426 * 0.95 * 0.8));   // 486万1426円 × 95% × 80% ＝ 369万4684円を控除
  assert.equal(run(s).r.principal, Math.round((2467316 + 17512876 - 4861426) * 0.8 * 0.95));   // 控除してから減額するのと同じ
  s.options.U9 = 'B';
  assert.equal(run(s).r.principal, Math.round((2467316 + 17512876 - 4861426) * 0.8 * 0.95));   // 障害年金は U9 によらない（U9 は遺族年金の論点）
  assert.ok(!relevantIssueIds(s).has('U9'));
  // 版2までの保存データの「障害・遺族の年金」は、遺族とあるもの・受取人を決めたものだけ遺族年金に分ける
  const old = { version: 2, payments: [{ type: 'pension', note: '障害厚生年金' }, { type: 'pension', note: '遺族厚生年金' }] };
  assert.deepEqual(normalize(old).payments.map((p) => p.type), ['pension', 'pension_izoku']);
});
t('自賠責の充当の方法による違い（設例の説明の数字）', () => {
  const s = stateFromExample(EXAMPLES.find((e) => e.id === 'common-jibai'));
  assert.equal(s.options.application, 'principal_waive', '設例は初期値の元本充当＋遅延損害金免除');
  const by = (a) => { s.options.application = a; const v = run(s); return { ...v.r, victimTotal: v.victimTotal }; };
  const w = by('principal_waive');
  assert.deepEqual([w.principal, w.unpaidInterest, w.victimTotal], [2750000, 164773, 3189773]);
  const l = by('legal');
  assert.deepEqual([l.interestPaid, l.principal, l.unpaidInterest, l.attorney, l.victimTotal], [130890, 2880890, 64879, 288089, 3233858]);   // 350万円 × 3% × 455日 / 365 ＝ 130,890円
  const p = by('principal_plus_interest');
  assert.deepEqual([p.principal, p.unpaidInterest, p.victimTotal], [2750000, 192821, 3245868]);   // 75万円 × 3% × 455日 / 365 ＝ 28,047円 を含む
});

t('費目拘束：労災の給付は対応する費目を超えて引かない', () => {
  const v = run(stateFromExample(EXAMPLES.find((e) => e.id === 'common-himoku')));
  const [ryoyo, kyugyo] = v.r.subrogation;
  assert.deepEqual([ryoyo.amount, ryoyo.discarded], [1000000, 1000000]);   // 治療費 100万が上限
  assert.deepEqual([kyugyo.amount, kyugyo.discarded], [1500000, 300000]);  // 休業損害 150万が上限
  assert.equal(v.r.groups.solatium.claim, 1500000);                       // 慰謝料は手つかず
});
t('人傷会社が自賠責から受けた額のうち保持できる額の目安（東京高判令和7年8月20日の数字）', () => {
  const v = run(stateFromExample(EXAMPLES.find((e) => e.id === 'TK-R07-08-20')));
  const j = v.r.jinsho;
  assert.equal(j.excess, 13091316);                 // 立替払の額
  assert.equal(j.subrogationRange, 0);              // 人傷保険金 5000万は全額が過失分に充てられる
  assert.equal(j.jibaiRetainable, 13091316);
  assert.equal(j.jibaiOverRecovered, 16991682);     // 判決の不当利得額
  assert.ok(v.warnings.some((w) => w.includes('自賠責保険会社')));
});
t('保持できる額の目安：自賠責基準の額が上限・被害者の請求額は変わらない', () => {
  const s = stateFromExample(EXAMPLES.find((e) => e.id === 'R05-10-16'));
  assert.equal(run(s).r.jinsho.jibaiRetainable, 15000000 + 1522078);
  s.basic.jinshoJibaiStandard = '12000000';
  const v = run(s);
  assert.equal(v.r.jinsho.jibaiRetainable, 12000000);
  assert.equal(v.r.principal, 17290006);
});
t('控除の順序を式で示す（U2 案A・案B、U9 案A）', () => {
  const s = stateFromExample(EXAMPLES.find((e) => e.id === 'common-kenpo'));
  let v = run(s);
  assert.equal(formulaText(v.r, v.input).text, '(2,460,000 × 0.7) − 700,000 − 300,000 = 722,000円');
  s.options.U2 = 'B';
  v = run(s);
  assert.equal(formulaText(v.r, v.input).text, '((2,460,000 − 700,000) × 0.7) − 300,000 = 932,000円');
  const d = run(stateFromExample(EXAMPLES.find((e) => e.id === 'common-death')));
  assert.equal(formulaText(d.r, d.input).text, '((35,500,000 − 2,400,000) × 0.8) − 14,500,472 = 11,979,528円');
});
t('図1 と案ごとの並列表示が控除の順序どおりに並ぶ', () => {
  const s = stateFromExample(EXAMPLES.find((e) => e.id === 'common-kenpo'));
  s.options.U2 = 'B';
  const v = run(s);
  const svg = waterfall(v);
  assert.ok(svg.indexOf('健保 療養（減額前）') < svg.indexOf('過失相殺'));
  const c = v.compare.find((x) => x.id === 'U2');
  const flow = orderFlow(c.results.map((x) => ({ ...x, selected: x.option === c.selected })), v.input);
  assert.ok(flow.includes('残 722,000円') && flow.includes('残 932,000円'));
});
t('素因減額と過失相殺がある事例で、控除の順序の案を切り替える', () => {
  const ex = (id) => stateFromExample(EXAMPLES.find((e) => e.id === id));
  const alt = (id, key, val) => { const s = ex(id); s.options[key] = val; return run(s).r.principal; };
  assert.equal(alt('pre-pension', 'U9', 'B'), alt('pre-pension', 'U9', 'A'));   // 障害年金は最判令和8年12月18日により U9 によらない（600万 × 0.8 × 0.95 = 456万を引く）
  assert.equal(alt('pre-kenpo', 'U2', 'B'), 2952000 - (1050000 + 400000) * 0.72 - 450000);
  assert.equal(alt('pre-kaigo', 'U2', 'B'), 8190000 - (2700000 + 3600000) * 0.63 - 700000);
  const s = ex('pre-jinsho'); s.basic.predispositionClause = false;
  assert.equal(run(s).r.jinsho.subrogationRange, 420000);                       // 基準が素因減額前の 700万になる
  const k = run(ex('pre-kaigo')).r.subrogation;
  assert.deepEqual(k.map((x) => x.discarded), [810000, 1080000]);              // 案Aでは費目拘束で頭打ち
});
t('主文の形：遅延損害金が付く額が請求額と同じなら「同額に対する」', () => {
  const sh = (id, f) => { const s = stateFromExample(EXAMPLES.find((e) => e.id === id)); if (f) f(s); return shubunText(run(s)).text; };
  // 事故日から元本の全額に遅延損害金（起算日が 1 つ）
  assert.equal(sh('common-himoku'), '1,500,000円及び同額に対する令和6年10月1日から支払済みまで年3パーセントの割合による金員');
  // 弁護士費用があっても、元本と同じく事故日からなら 1 つにまとまる
  assert.equal(sh('common-himoku', (s) => { s.options.attorneyMode = 'rate'; s.options.attorneyPercent = '10'; }), '1,650,000円及び同額に対する令和6年10月1日から支払済みまで年3パーセントの割合による金員');
  // 法定充当の後：元本は支払日の翌日から、弁護士費用は事故日から
  assert.match(sh('common-death'), /^13,177,480円及びうち11,979,528円に対する令和6年12月21日から、うち1,197,952円に対する令和6年5月20日から各/);
  // 法定充当の後：元本は支払日の翌日から、弁護士費用は事故日から（内金ごとに起算日が異なる）
  assert.match(sh('pre-pension'), /^11,566,140円及びうち10,514,673円に対する令和6年10月1日から、うち1,051,467円に対する令和5年6月1日から各支払済みまで/);
  // 基準日までの遅延損害金を含む：遅延損害金が付く額は請求額と異なる
  assert.match(sh('R04-03-24'), /^1,563,978円及びうち1,407,804円に対する平成30年5月31日から、うち140,000円に対する平成29年4月25日から各/);
  // 弁護士費用なし・法定充当なし
  assert.equal(sh('common-kenpo'), '722,000円及び同額に対する令和6年11月15日から支払済みまで年3パーセントの割合による金員');
});
t('自賠責・任意保険の内払の充当の初期値は、どちらも元本充当（遅延損害金は請求しない）。法定充当を選べる。前の版の保存データは前の扱いのまま', () => {
  const s = emptyState();
  Object.assign(s.basic, { accidentDate: '2024-01-10', endDate: '2025-01-10' });
  s.damages = [{ group: 'solatium', label: '', amount: '1000000' }];
  s.payments = [{ date: '2024-07-10', type: 'nini', amount: '300000', application: '', note: '', niniKind: 'other' }, { date: '2024-07-10', type: 'jibai', amount: '200000', application: '', note: '' }];
  assert.deepEqual([s.options.application, s.options.applicationNini], ['principal_waive', 'principal_waive']);
  // 初期値：どちらも事故日に遡って元本から引く（遅延損害金への充当はない）
  assert.deepEqual([run(s).r.interestPaid, run(s).r.principal], [0, 500000]);
  // 設例・判例の再現は、自賠責を法定充当で計算する
  assert.equal(stateFromExample({ state: { basic: {}, options: {}, damages: [], payments: [] } }).options.application, 'legal');
  s.options.application = 'legal';
  const r = run(s).r;
  // 任意保険 30万円は事故日に遡って元本から引き、自賠責 20万円は 70万円の 182日分の遅延損害金 10,471円に先に充てる（手計算）
  assert.deepEqual([r.interestPaid, r.principal], [10471, 510471]);
  s.options.applicationNini = 'legal';
  assert.equal(run(s).r.interestPaid, 14958);   // 100万円 × 3% × 182日 / 365 ＝ 14,958円を任意保険の支払で先に払う
  const old = JSON.parse(JSON.stringify(emptyState())); delete old.options.applicationNini; old.options.application = 'legal';
  assert.equal(normalize(old).options.applicationNini, 'legal');
  s.options.applicationNini = 'principal_waive'; s.payments[0].application = 'legal';   // 支払ごとの指定が優先
  assert.equal(run(s).r.interestPaid, 14958);
});
t('最判令和8年12月15日：人傷会社の請求額は、代位取得額から自賠責から受けた額を引く（U8 案B）', () => {
  const s = stateFromExample(EXAMPLES.find((e) => e.id === 'R08-12-15'));
  assert.equal(s.options.U8, 'B');
  const v = run(s);
  assert.deepEqual([v.r.jinsho.subrogationRange, v.r.jinsho.insurerClaim.B, v.r.jinsho.insurerClaim.A], [4233635, 3033635, 4233635]);
  const c = plaintiffClaims(v, s);
  assert.deepEqual([c[1].amount, c[1].text], [3033635, '3,033,635円及び同額に対する平成29年6月14日から支払済みまで年5パーセントの割合による金員']);
  assert.equal(3033635 + 6224407, 9258042);   // 判決の認容額（物損 622万4407円を合わせた額）
  // 版1の保存データの U8（判決前の初期値の案A）は案B に直す。版2で選んだ案A はそのまま
  assert.equal(normalize({ version: 1, options: { U8: 'A' } }).options.U8, 'B');
  assert.equal(normalize({ options: { U8: 'A' } }).options.U8, 'B');
  assert.equal(normalize({ version: 2, options: { U8: 'A' } }).options.U8, 'A');
});
t('原告ごとの請求額：被害者と人傷会社（U8・U11、人傷保険金を分けて払ったとき）', () => {
  const s = stateFromExample(EXAMPLES.find((e) => e.id === 'common-jinsho'));
  let c = plaintiffClaims(run(s), s);
  assert.deepEqual(c.map((x) => [x.who, x.amount]), [['被害者', 2700000], ['人身傷害保険会社', 0]]);
  assert.equal(c[1].text, '請求できる額はありません。');   // 代位の範囲 72万円 − 自賠責からの回収 195万円（最判令和8年12月15日。U8 案B）
  s.options.U8 = 'A';   // その事件の原審の考え方
  c = plaintiffClaims(run(s), s);
  assert.deepEqual(c.map((x) => [x.who, x.amount]), [['被害者', 2700000], ['人身傷害保険会社', 720000]]);
  assert.equal(c[1].text, '720,000円及び同額に対する令和7年7月1日から支払済みまで年3パーセントの割合による金員');
  s.options.U11 = 'B';
  assert.match(plaintiffClaims(run(s), s)[1].text, /令和7年6月30日から/);
  s.options.U11 = 'C';
  assert.match(plaintiffClaims(run(s), s)[1].text, /訴状送達の日の翌日から/);
  // 損害 500万円・過失4割で請求権 300万円。人傷 300万円（7月31日）と 100万円（9月30日）。
  // 被害者の過失分 200万円は先の支払で埋まり、代位は 1回目 100万円・2回目 100万円（裁判基準差額説。手計算）
  const t2 = emptyState();
  Object.assign(t2.basic, { accidentDate: '2024-07-01', negligencePercent: '40' });
  t2.damages = [{ group: 'solatium', label: '', amount: '5000000' }];
  t2.payments = [{ date: '2025-07-31', type: 'jinsho', amount: '3000000', application: '', note: '' }, { date: '2025-09-30', type: 'jinsho', amount: '1000000', application: '', note: '' }];
  c = plaintiffClaims(run(t2), t2);
  assert.deepEqual(c.map((x) => x.amount), [1000000, 2000000]);
  assert.equal(c[1].text, '2,000,000円及びうち1,000,000円に対する令和7年8月1日から、うち1,000,000円に対する令和7年10月1日から各支払済みまで年3パーセントの割合による金員');
  // 人傷保険金がなければ被害者だけ
  assert.equal(plaintiffClaims(run(stateFromExample(EXAMPLES[0])), stateFromExample(EXAMPLES[0])).length, 1);
});
console.log(`examples: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
