// 死亡事案：相続分・souzokufig の取り込み・相続人ごとの計算
import assert from 'node:assert/strict';
import { parseShare, shareText, byShare, shareCheck, readSouzokufig, decedentCandidates, heirsFromSouzokufig, heirState } from '../site/js/app/heirs.mjs';
import { emptyState, run, damagesOf, normalize, anonymize } from '../site/js/app/model.mjs';

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  NG  ', name); console.log(e.message); } };

t('相続分の読み方と按分（円未満切り捨て）', () => {
  assert.deepEqual(parseShare('1/2'), { n: 1, d: 2 });
  assert.deepEqual(parseShare('２分の１'), { n: 1, d: 2 });
  assert.deepEqual(parseShare('2/4'), { n: 1, d: 2 });
  assert.deepEqual(parseShare('0.25'), { n: 1, d: 4 });
  assert.deepEqual(parseShare('1'), { n: 1, d: 1 });
  assert.equal(parseShare('半分'), null);
  assert.equal(shareText({ n: 1, d: 3 }), '3分の1');
  assert.equal(byShare(10000001, { n: 1, d: 3 }), 3333333);
  assert.equal(shareCheck([{ share: '1/2' }, { share: '1/4' }, { share: '1/4' }]).ok, true);
  assert.match(shareCheck([{ share: '1/2' }, { share: '1/3' }]).message, /6分の5/);
});

// souzokufig の形の JSON：夫 D（被害者）、妻 W、子 A・B。B は D の相続を放棄。A は D の死亡の後に死亡し、その子 a1・a2 が相続
const souzoku = () => {
  const st = { version: 1, persons: [], events: [], rootId: 'D', opts: { baseDate: '', illegit2001: 'equal', illegitByDec: {} }, adjust: {} };
  let n = 0;
  const P = (id, name, birth, f, m) => { st.persons.push({ id, name }); st.events.push({ id: `e${++n}`, type: 'birth', child: id, date: birth, father: f, mother: m, legit: 'auto' }); };
  P('D', '甲野太郎', '1960-01-01'); P('W', '甲野花子', '1962-01-01');
  st.events.push({ id: `e${++n}`, type: 'marriage', date: '1985-01-01', a: 'D', b: 'W' });
  P('A', '甲野一郎', '1987-01-01', 'D', 'W'); P('B', '甲野二郎', '1989-01-01', 'D', 'W');
  P('a1', '甲野春子', '2015-01-01', 'A'); P('a2', '甲野夏子', '2017-01-01', 'A');
  st.events.push({ id: `e${++n}`, type: 'death', date: '2025-04-01', person: 'D' });
  st.events.push({ id: `e${++n}`, type: 'houki', date: '2025-06-01', person: 'B', decedent: 'D' });
  st.events.push({ id: `e${++n}`, type: 'death', date: '2025-08-01', person: 'A' });
  return st;
};

t('souzokufig の JSON から、被相続人の候補と、最後に取得する人・割合を求める（相続放棄・数次相続）', () => {
  const sz = readSouzokufig(JSON.stringify(souzoku()));
  const c = decedentCandidates(sz);
  assert.deepEqual(c.map((x) => [x.id, x.name, x.date]), [['D', '甲野太郎', '2025-04-01'], ['A', '甲野一郎', '2025-08-01']]);
  const r = heirsFromSouzokufig(sz, 'D', '2026-12-07');
  assert.equal(r.decedentName, '甲野太郎');
  // 妻 1/2。子は A だけ（B は放棄）で 1/2。A の分は A の相続人（妻はいないので子 a1・a2）へ 1/4 ずつ
  const got = Object.fromEntries(r.heirs.map((h) => [h.name, [h.relation, h.share]]));
  assert.deepEqual(got['甲野花子'], ['配偶者', '1/2']);
  assert.deepEqual(got['甲野春子'], ['相続人の相続人', '1/4']);
  assert.deepEqual(got['甲野夏子'], ['相続人の相続人', '1/4']);
  assert.equal(got['甲野二郎'], undefined);
  assert.throws(() => readSouzokufig('{"a":1}'), /相続関係説明図等メーカー/);
});

const deathState = () => {
  const s = emptyState();
  s.basic.accidentDate = '2025-04-01'; s.basic.negligencePercent = '20';
  s.damages = [
    { group: 'funeral', label: '葬儀費', amount: '1500000' },
    { group: 'ippitsu', label: '死亡逸失利益', amount: '40000001' },
    { group: 'solatium', label: '死亡慰謝料', amount: '24000000' },
  ];
  s.payments = [
    { date: '2025-09-30', type: 'jibai', amount: '30000000', application: '', note: '', niniKind: 'other', heir: '' },
    { date: '2025-12-15', type: 'pension_izoku', amount: '3000000', application: '', note: '遺族厚生年金（支給確定分）', niniKind: 'other', heir: 'h1' },
  ];
  s.death = { enabled: true, decedent: '甲野太郎', deathDate: '2025-04-01', source: '', heirs: [
    { key: 'h1', name: '甲野花子', relation: '配偶者', share: '1/2', own: '1000000', ownOther: '', ownOtherLabel: '' },
    { key: 'h2', name: '甲野一郎', relation: '子', share: '1/4', own: '500000', ownOther: '', ownOtherLabel: '' },
    { key: 'h3', name: '甲野二郎', relation: '子', share: '1/4', own: '500000', ownOther: '', ownOtherLabel: '' },
  ] };
  return s;
};

t('相続人ごとの計算：被相続人の損害・既払金を相続分で分け、固有の慰謝料と受給権者の遺族年金を加える', () => {
  const s = deathState();
  const hs = heirState(s, s.death.heirs[0], damagesOf);
  assert.deepEqual(hs.damages.map((d) => [d.group, d.amount]), [['funeral', '750000'], ['ippitsu', '20000000'], ['solatium', '12000000'], ['solatium', '1000000']]);
  assert.deepEqual(hs.payments.map((p) => [p.type, p.amount]), [['jibai', '15000000'], ['pension_izoku', '3000000']]);
  assert.equal(hs.case.plaintiff, '甲野花子');
  const h2 = heirState(s, s.death.heirs[1], damagesOf);
  assert.deepEqual(h2.payments.map((p) => [p.type, p.amount]), [['jibai', '7500000']]);
  assert.equal(h2.damages.find((d) => d.group === 'ippitsu').amount, '10000000');   // 40000001 × 1/4 の切り捨て

  const v = run(s);
  assert.equal(v.ok, true);
  assert.equal(v.death.heirs.length, 3);
  // 被相続人の欄には受取人を決めた既払金（遺族年金）を入れない
  assert.ok(!v.input.payments.some((p) => p.type === 'pension_izoku'));
  const [a, b] = v.death.heirs.map((x) => x.view);
  // 遺族年金は配偶者の分の逸失利益（等の消極損害）からだけ控除する（最大判平成5年3月24日）
  const pen = a.r.allocations.filter((x) => x.type === 'pension_izoku');
  assert.ok(pen.length && pen.every((x) => x.group === 'ippitsu'));
  // U9 案A（過失相殺の前に控除）：300万×（1−0.2）＝240万だけ請求権が減る
  assert.equal(pen.reduce((t, x) => t + x.amount, 0), 2400000);
  assert.ok(!b.r.allocations.some((x) => x.type === 'pension_izoku'));
  assert.equal(b.ok, true);
});

t('保存データと名前等を消した保存', () => {
  const s = normalize(JSON.parse(JSON.stringify(deathState())));
  assert.equal(s.death.heirs.length, 3);
  assert.equal(s.payments[1].heir, 'h1');
  const n = normalize({ payments: [{ type: 'jibai', amount: '1', heir: 'h1' }] });
  assert.equal(n.payments[0].heir, '');   // 相続人の欄がなければ受取人は消す
  const an = anonymize(deathState());
  assert.deepEqual(an.death.heirs.map((h) => h.name), ['相続人1', '相続人2', '相続人3']);
  assert.equal(an.death.decedent, '');
});

console.log(`heirs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
