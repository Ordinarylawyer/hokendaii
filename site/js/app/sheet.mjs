// アプリ独自の損害額一覧表（Excel）。共通書式は使わない。
// 項目と並びは共通書式（裁判所公表）に合わせるが、体裁・見出しの文言・数式は独自のもの（共通書式のセル配置等は写さない）。
// 金額は値で書く（アプリの計算結果と一致させる）。DOM を使わないので、テストからも読める。
import { BENEFITS, GROUPS } from '../engine/engine.mjs';
import { DATA } from '../data.mjs';
import { computeDetail, mergeDamages } from './detail.mjs';
import { shubunText, plaintiffClaims, COMPARABLE, relevantIssueIds, positionText, propertyShubunText } from './model.mjs';
import { parseShare, shareText } from './heirs.mjs';
import { shortLabel, formulaText } from './charts.mjs';
import { pct, wareki } from './format.mjs';
import { dateSerial } from './xlsx.mjs';
import { propertyOf, propertyInUse, insuranceNote, ADDBACK_LABEL } from './property.mjs';

const num = (v) => { const s = String(v ?? '').replace(/[,，\s円]/g, ''); const x = Number(s); return s !== '' && Number.isFinite(x) ? x : 0; };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const fmt = (n) => Math.round(n).toLocaleString('ja-JP');
const T = (v, s, span) => (span ? { v, s, span } : { v, s });
const KS = '損害額一覧表・';   // 共通書式の対応欄の頭

// 費目ごとの金額だけを入れたときの、共通書式の対応欄
const GROUP_CORR = {
  medical: ['積極損害', '治療費・文書料'], medical_other: ['積極損害', 'その他の療養費'], care: ['積極損害', '介護費'],
  funeral: ['積極損害', 'その他積極損害'], other: ['積極損害', 'その他積極損害'],
  kyugyo: ['消極損害', '休業損害'], ippitsu: ['消極損害', '逸失利益'], negative: ['消極損害', 'その他消極損害'], solatium: ['慰謝料', '慰謝料'],
};
const SEC_ORDER = ['積極損害', '消極損害', '慰謝料'];

// 損害項目の行：{ sec, label, amount, detail, evidence, corr }
export function damageItems(state, view) {
  const d = state.detail;
  const simpleItems = (list, detail = '') => list.filter((x) => num(x.amount)).map((x) => {
    const [sec, corr] = GROUP_CORR[x.group] || ['積極損害', 'その他積極損害'];
    return { sec, label: x.label || GROUPS[x.group], amount: num(x.amount), detail, evidence: '', corr: KS + corr };
  });
  const bySec = (list) => list.map((x, i) => [x, i]).sort((a, b) => SEC_ORDER.indexOf(a[0].sec) - SEC_ORDER.indexOf(b[0].sec) || a[1] - b[1]).map(([x]) => x);
  if (!d.enabled) return bySec(simpleItems(state.damages));
  const c = computeDetail(d, state.case, { accidentDate: state.basic.accidentDate, rate: view.input.rate });
  const out = [];
  const add = (sec, label, amount, detail, evidence, corr) => { if (amount) out.push({ sec, label, amount, detail: detail || '', evidence: evidence || '', corr: KS + corr }); };
  const billEv = [...new Set(d.bills.map((b) => b.evidence).filter(Boolean))].join('、');
  add('積極損害', '治療費・文書料', c.items.bills, '「治療費等の明細」のとおり', billEv, '治療費・文書料');
  add('積極損害', '装具・器具等購入費', c.items.brace, d.brace.reason, d.brace.evidence, '装具・器具等購入費');
  add('積極損害', '入院雑費', c.items.hospMisc, d.hospMisc.reason || `${fmt(num(d.hospMisc.daily))}円 × ${c.hospMisc.days}日`, d.hospMisc.evidence, '入院雑費');
  add('積極損害', '入院付添費', c.items.hospCare, d.hospCare.reason || `${fmt(num(d.hospCare.daily))}円 × ${c.hospCare.days}日`, d.hospCare.evidence, '入院付添費');
  add('積極損害', '通院交通費', c.items.transport, c.transportRows.filter((t) => t.amount).map((t) => `${t.hospital || ''} ${t.car ? `自家用車 ${t.km}km × ${t.perKm}円` : `${fmt(num(t.oneWay))}円`} × 2 × ${t.daysUsed}日`).join('、'), [...new Set(d.transport.map((t) => t.evidence).filter(Boolean))].join('、'), '通院交通費');
  for (const r of c.lists.medicalOther) add('積極損害', r.label || 'その他の療養費', num(r.amount), r.reason, r.evidence, 'その他の療養費');
  for (const r of c.lists.care) add('積極損害', r.label || '介護費', num(r.amount), r.reason, r.evidence, '介護費');
  for (const r of d.otherActive) add('積極損害', r.label || 'その他積極損害', num(r.amount), r.reason, r.evidence, 'その他積極損害');
  const kd = c.kPeriods.filter((p) => p.amount).map((p, i) => `${fmt(num(d.kyugyo.periods[i].daily))}円 × ${p.days}日 × ${num(d.kyugyo.periods[i].rate)}%`);
  add('消極損害', '休業損害', c.items.kyugyo, [d.kyugyo.reason, kd.join(' ＋ ')].filter(Boolean).join('。'), d.kyugyo.evidence, '休業損害');
  const id = c.iPeriods.filter((p) => p.amount).map((p, i) => `${fmt(num(d.ippitsu.periods[i].income))}円 × ${num(d.ippitsu.periods[i].lossRate)}%${num(d.ippitsu.periods[i].livingRate) ? ` × (1 − ${num(d.ippitsu.periods[i].livingRate)}%)` : ''} × ${p.coef.toFixed(4)}（${p.startAge}歳〜${p.endAge}歳）`);
  add('消極損害', '逸失利益', c.items.ippitsu, [d.ippitsu.reason, id.join(' ＋ ')].filter(Boolean).join('。'), d.ippitsu.evidence, '逸失利益');
  for (const r of d.otherPassive) add('消極損害', r.label || 'その他消極損害', num(r.amount), r.reason, r.evidence, 'その他消極損害');
  for (const r of d.solatium) add('慰謝料', r.kind || '慰謝料', num(r.amount), r.reason, r.evidence, '慰謝料');
  // 詳しい入力がない費目は、費目ごとの金額を使う
  const m = mergeDamages(d, state.damages, state.case, { accidentDate: state.basic.accidentDate, rate: view.input.rate });
  return bySec([...out, ...simpleItems(m.simple, '費目ごとの金額の入力による')]);
}

// 支払ごとの処理の行（画面の「支払ごとの処理」と同じ考え方）
export function paymentRows(view) {
  const r = view.r;
  return r.log.filter((l) => l.step !== '損害').map((l) => {
    const type = l.type || (l.step === '人傷' ? 'jinsho' : '');
    const sub = r.subrogation.find((s) => s.date === l.date && s.type === type && (l.deducted === undefined || s.amount === l.deducted));
    let label = type ? shortLabel(type) : '';
    const amount = l.amount ?? l.paid ?? l.excess ?? null;
    let toInterest = l.toInterest ?? null;
    let toPrincipal = l.toPrincipal ?? l.deducted ?? (l.step === '人傷' ? sub?.amount : null) ?? null;
    if (l.step.startsWith('弁済（元本')) toPrincipal = l.amount;
    const note = [];
    if (l.order) note.push(l.order === 'after' ? '過失相殺・素因減額の前に控除' : '過失相殺・素因減額の後に控除');
    if (l.timing) note.push(l.timing === 'tort' ? '不法行為の時に填補' : '支払の時に填補');
    if (sub?.discarded) note.push(`費目拘束により ${fmt(sub.discarded)}円 は控除しない`);
    if (l.step === '人傷') note.push(`代位の範囲 ${fmt(l.subrogationRange)}円`);
    if (l.overLimit) { label = '人傷（保険金額を超える分）'; toPrincipal = null; note.push('自賠責保険金の立替払として控除（次の行）'); }
    if (l.fromJinsho) label = '自賠責（人傷会社の立替払）';
    return { date: l.date || '', label, step: l.step, amount, toInterest, toPrincipal, principal: Number.isFinite(l.principal) ? l.principal : null, note: note.join('。') };
  });
}

// シートを作る。opts: { today }
export function buildListSheets(state, view, opts = {}) {
  const k = state.case, b = state.basic, d = state.detail;
  const r = view.r, input = view.input, o = view.opt;
  const today = opts.today;
  const items = damageItems(state, view);

  // ---------- シート1 損害額一覧 ----------
  const W = 6;
  const blank = () => [];
  const head = (...xs) => xs.map((x) => T(x, 'head'));
  const sec = (label) => [T(label, 'sec', W)];
  const rows = [];
  rows.push([T('損害額一覧表', 'title')]);
  rows.push([T(`${[k.caseNo, k.plaintiff ? `原告 ${k.plaintiff}` : '', k.defendant ? `被告 ${k.defendant}` : ''].filter(Boolean).join('　')}`, 'text', 4), null, null, null, T('作成日', 'head'), today ? T(dateSerial(today), 'date') : null]);
  rows.push(blank());
  rows.push(sec('計算の前提'));
  const pre = [
    ['事故日', isDate(input.accidentDate) ? wareki(input.accidentDate) : ''],
    [k.fixedLabel || '症状固定日', isDate(k.fixedDate) ? wareki(k.fixedDate) : ''],
    ['遅延損害金の利率', `年${pct(input.rate)}`],
    ['被害者の過失割合', pct(input.negligence)],
    ['素因減額', pct(input.predisposition)],
    ['計算で採った考え方', (() => { const rel = relevantIssueIds(state); return [...COMPARABLE, 'U13'].filter((id) => rel.has(id)).map((id) => positionText(id, state.options[id])).join('。') || '—'; })()],
    ...[['自賠責の充当の方法（初期値）', o.application], ['任意保険の内払の充当の方法（初期値）', state.options.applicationNini]].map(([l, k]) => [l, { legal: '法定充当（遅延損害金 → 元本）', principal_plus_interest: '元本充当（確定遅延損害金を別に請求）', principal_waive: '元本充当（充当額の遅延損害金は請求しない）' }[k] || '']),
  ];
  for (const [label, v] of pre) rows.push([T(label, 'text'), T(v, 'text', 4)]);
  rows.push(blank());

  rows.push(head('区分', '項目', '金額（円）', '計算の内訳・理由', '証拠', '共通書式の対応欄'));
  for (const s of SEC_ORDER) {
    const list = items.filter((x) => x.sec === s);
    if (!list.length) continue;
    list.forEach((x, i) => rows.push([T(i === 0 ? s : '', 'text'), T(x.label, 'text'), T(x.amount, 'num'), T(x.detail, 'text'), T(x.evidence, 'text'), T(x.corr, 'note')]));
    rows.push([T('', 'text'), T(`${s}の計`, 'sec'), T(list.reduce((t, x) => t + x.amount, 0), 'numb'), T('', 'text'), T('', 'text'), T('', 'text')]);
  }
  rows.push([T('', 'sec'), T('損害額', 'sec'), T(r.damageTotal, 'numb'), T('', 'sec'), T('', 'sec'), T(`${KS}小計`, 'note')]);
  if (input.predisposition) rows.push([T('', 'text'), T(`素因減額（${pct(input.predisposition)}）後`, 'text'), T(r.afterPredisposition, 'num'), T('', 'text'), T('', 'text'), T(`${KS}素因減額`, 'note')]);
  rows.push([T('', 'text'), T(`過失相殺（被害者の過失 ${pct(input.negligence)}）後`, 'text'), T(r.afterNegligence, 'num'), T('', 'text'), T('', 'text'), T(`${KS}過失相殺後`, 'note')]);
  rows.push(blank());

  // 損害の填補
  const pays = paymentRows(view);
  rows.push(sec('損害の填補（既払金・保険給付）'));
  rows.push(head('支払日', '種類・処理', '支払額（円）', '遅延損害金に充当（円）', '元本から控除（円）', '備考'));
  for (const p of pays) rows.push([T(isDate(p.date) ? dateSerial(p.date) : '', 'date'), T(`${p.label}\n${p.step}`, 'text'), T(p.amount, 'num'), T(p.toInterest, 'num'), T(p.toPrincipal, 'num'), T(p.note, 'note')]);
  if (!pays.length) rows.push([T('', 'text'), T('なし', 'text')]);
  const ft = formulaText(r, input);
  rows.push([T('残元本の計算', 'text'), T(ft.text, 'text', 5)]);
  rows.push(blank());

  rows.push(sec('請求額'));
  rows.push([T('', 'text'), T('控除後（残元本）', 'text'), T(r.principal, 'num'), T('', 'text'), T('', 'text'), T(`${KS}控除後`, 'note')]);
  rows.push([T('', 'text'), T('弁護士費用', 'text'), T(r.attorney, 'num'), T('', 'text'), T('', 'text'), T(`${KS}弁護士費用`, 'note')]);
  if (r.interestArrears) rows.push([T('', 'text'), T('充当しきれなかった遅延損害金', 'text'), T(r.interestArrears, 'num'), T('', 'text'), T('', 'text'), T('共通書式に欄なし', 'note')]);
  if (r.fixedInterest) rows.push([T('', 'text'), T('元本充当額の確定遅延損害金', 'text'), T(r.fixedInterest, 'num'), T('', 'text'), T('', 'text'), T('共通書式に欄なし', 'note')]);
  rows.push([T('', 'sec'), T('合計', 'sec'), T(r.principal + r.attorney + r.interestArrears + r.fixedInterest, 'numb'), T('', 'sec'), T('', 'sec'), T(`${KS}合計（遅延損害金を除く）`, 'note')]);
  const sh = shubunText(view);
  if (view.death) {
    // 死亡事案：相続人ごとの請求額（上の表は被相続人の分。相続前）
    rows.push(blank());
    rows.push(sec('相続人ごとの請求額'));
    const withProp = view.death.propertyTotal > 0;
    rows.push(head('相続人', '相続分', '残元本（円）', '弁護士費用（円）', '請求額（主文の形）', '共通書式の対応欄'));
    for (const { heir, view: hv, property } of view.death.heirs) {
      if (!hv.ok) continue;
      const t = shubunText(hv);
      const pt = withProp ? propertyShubunText(property, hv.input) : '';
      rows.push([T(`${heir.name}${heir.relation ? `（${heir.relation}）` : ''}`, 'text'), T(shareText(parseShare(heir.share)), 'text'), T(hv.r.principal, 'num'), T(hv.r.attorney, 'num'), T(`${withProp ? '人損 ' : ''}${t.text}${t.note ? `（${t.note}）` : ''}${pt ? `。物損 ${pt}（物損の相続分 ${property.toLocaleString('ja-JP')}円）` : ''}`, 'text'), T('相続等一覧表', 'note')]);
    }
    rows.push([T('相続人ごとの計算', 'note', W)]);
    rows.push([T('被相続人の損害と、受取人を定めない既払金を、相続分で費目ごとに按分（円未満切り捨て）し、固有の損害（遺族固有の慰謝料。民法711条）と、その相続人だけが受けた給付（遺族年金等。受給権者が相続した逸失利益から控除）を加えて、相続人ごとに計算した。物損は、被相続人の物損の請求額を相続分で按分した（円未満切り捨て）。上の表は、相続人ごとに分ける前の被相続人の分である。', 'note', W)]);
  } else rows.push([T('請求額（主文の形）', 'text'), T(sh.text + (sh.note ? `（${sh.note}）` : ''), 'text', 5)]);
  if (r.jinsho) {
    const ins = plaintiffClaims(view, state)[1];
    rows.push([T('人身傷害保険会社の請求額（主文の形）', 'text'), T(`${ins.text}（${ins.note}遅延損害金は${positionText('U11', ins.u11)}）`, 'text', 5)]);
  }
  rows.push(blank());

  // 物損（人身損害とは別に計算する）
  if (propertyInUse(state)) {
    const pc = propertyOf(state);
    const KP = '損害額一覧表（物的損害）・';
    rows.push(sec('物損'));
    rows.push(head('区分', '項目', '金額（円）', '計算の内訳・理由', '証拠', '共通書式の対応欄'));
    pc.rows.filter((x) => x.amount || x.reason).forEach((x, i) => rows.push([T(i === 0 ? '損害' : '', 'text'), T(`${x.label}${x.cover && x.amount && pc.insurance.paid ? '（車両保険の対象）' : ''}`, 'text'), T(x.amount, 'num'), T(x.reason, 'text'), T(x.evidence, 'text'), T(KP + (x.fixed ? x.label : '空き行'), 'note')]));
    rows.push([T('', 'sec'), T('損害額', 'sec'), T(pc.subtotal, 'numb'), T('', 'sec'), T('', 'sec'), T(`${KP}小計`, 'note')]);
    rows.push([T('', 'text'), T(`過失相殺（被害者の過失 ${pc.ratePercent}%）後`, 'text'), T(pc.afterNeg, 'num'), T('', 'text'), T('', 'text'), T(`${KP}過失相殺後`, 'note')]);
    if (pc.insurance.paid) {
      rows.push([T('', 'text'), T('車両保険金（支払額）', 'text'), T(-pc.insurance.paid, 'num'), T(pc.insurance.deductible ? `免責 ${fmt(pc.insurance.deductible)}円` : '', 'text'), T(pc.insurance.evidence, 'text'), T(`${KP}車両保険金`, 'note')]);
      if (pc.insurance.addBack) rows.push([T('', 'text'), T(ADDBACK_LABEL, 'text'), T(pc.insurance.addBack, 'num'), T(insuranceNote(pc, positionText('U13', state.options.U13 || 'A')), 'text'), T('', 'text'), T(`${KP}損害の填補等`, 'note')]);
    }
    for (const x of pc.paid) rows.push([T('', 'text'), T(x.label, 'text'), T(-x.amount, 'num'), T(x.date ? `${wareki(x.date)} 支払` : '', 'text'), T('', 'text'), T(`${KP}損害の填補等`, 'note')]);
    rows.push([T('', 'text'), T('控除後', 'text'), T(pc.deducted, 'num'), T('', 'text'), T('', 'text'), T(`${KP}控除後`, 'note')]);
    if (pc.attorney) rows.push([T('', 'text'), T('弁護士費用', 'text'), T(pc.attorney, 'num'), T('', 'text'), T('', 'text'), T(`${KP}弁護士費用`, 'note')]);
    rows.push([T('', 'sec'), T('合計（物損）', 'sec'), T(pc.total, 'numb'), T('', 'sec'), T('', 'sec'), T(`${KP}合計`, 'note')]);
    rows.push(blank());
  }
  rows.push([T('このアプリ（hokendaii）が独自の体裁で作った一覧表です。項目と並びは、裁判所が公表している交通事故訴訟の共通書式に合わせています（共通書式そのものではありません）。金額は計算結果の値で、数式は入っていません。', 'note', W)]);

  const sheets = [{ name: '損害額一覧', cols: [16, 26, 14, 40, 14, 26], rows }];

  // ---------- シート2 治療費等の明細 ----------
  if (d.enabled && (d.bills.length || d.transport.length)) {
    const c = computeDetail(d, k, { accidentDate: b.accidentDate, rate: input.rate });
    const r2 = [[T('治療費等の明細', 'title')], [], [T('治療費・文書料', 'sec', 7)]];
    r2.push(head('医療機関', '年月', '入院日数', '通院日数', '金額（円）', '証拠', '備考'));
    const byHosp = new Map();
    for (const x of d.bills) {
      const e = byHosp.get(x.hospital || '') || { in: 0, out: 0, amount: 0 };
      e.in += num(x.inDays); e.out += num(x.outDays); e.amount += num(x.amount); byHosp.set(x.hospital || '', e);
      r2.push([T(x.hospital, 'text'), T(/^\d{4}-\d{2}$/.test(x.ym || '') ? x.ym.replace('-', '/') : '', 'text'), T(num(x.inDays) || null, 'num'), T(num(x.outDays) || null, 'num'), T(num(x.amount), 'num'), T(x.evidence, 'text'), T(x.note, 'text')]);
    }
    for (const [h, e] of byHosp) r2.push([T(`${h || '（医療機関なし）'} 小計`, 'sec'), T('', 'sec'), T(e.in, 'numb'), T(e.out, 'numb'), T(e.amount, 'numb'), T('', 'sec'), T('', 'sec')]);
    r2.push([T('合計', 'sec'), T('', 'sec'), T([...byHosp.values()].reduce((s, e) => s + e.in, 0), 'numb'), T([...byHosp.values()].reduce((s, e) => s + e.out, 0), 'numb'), T(c.items.bills, 'numb'), T('', 'sec'), T('', 'sec')]);
    r2.push([]);
    r2.push([T('通院交通費', 'sec', 7)]);
    r2.push(head('医療機関', '片道（円）', '日数', '計算', '金額（円）', '証拠', '備考'));
    for (const t of c.transportRows) r2.push([T(t.hospital, 'text'), T(t.oneWayCost, 'num'), T(t.daysUsed, 'num'), T(`${t.car ? `自家用車：片道 ${t.km}km × ${t.perKm}円/km` : '公共交通機関：片道の運賃'} × 2 × ${t.daysUsed}日${t.days === '' || t.days === undefined ? '（通院日数の合計）' : ''}`, 'text'), T(t.amount, 'num'), T(t.evidence, 'text'), T(t.note, 'text')]);
    r2.push([T('合計', 'sec'), T('', 'sec'), T('', 'sec'), T('', 'sec'), T(c.items.transport, 'numb'), T('', 'sec'), T('', 'sec')]);
    sheets.push({ name: '治療費等の明細', cols: [22, 12, 10, 26, 14, 14, 22], rows: r2 });
  }

  // ---------- シート3 計算の明細 ----------
  const r3 = [[T('計算の明細', 'title')], []];
  if (d.enabled) {
    const c = computeDetail(d, k, { accidentDate: b.accidentDate, rate: input.rate });
    if (c.items.kyugyo) {
      r3.push([T('休業損害', 'sec', 7)]);
      r3.push(head('期間', '始期', '終期', '日額（円）', '日数', '割合', '金額（円）'));
      c.kPeriods.forEach((p, i) => {
        if (!p.amount) return;
        const q = d.kyugyo.periods[i];
        r3.push([T(`期間${i + 1}${q.mode === '休業日数' ? '（日数で計算）' : ''}`, 'text'), T(isDate(p.start) ? dateSerial(p.start) : '', 'date'), T(isDate(q.end) ? dateSerial(q.end) : '', 'date'), T(num(q.daily), 'num'), T(p.days, 'num'), T(num(q.rate) / 100, 'pct'), T(p.amount, 'num')]);
      });
      r3.push([T('合計', 'sec'), ...Array(5).fill(T('', 'sec')), T(c.items.kyugyo, 'numb')]);
      r3.push([]);
    }
    if (c.items.ippitsu) {
      r3.push([T('逸失利益', 'sec', 7)]);
      r3.push(head('期間', '基礎収入（円）', '労働能力喪失率', '生活費控除率', '年齢', 'ライプニッツ係数', '金額（円）'));
      c.iPeriods.forEach((p, i) => {
        if (!p.amount) return;
        const q = d.ippitsu.periods[i];
        r3.push([T(`期間${i + 1}`, 'text'), T(num(q.income), 'num'), T(num(q.lossRate) / 100, 'pct'), T(num(q.livingRate) / 100, 'pct'), T(`${p.startAge}歳〜${p.endAge}歳（${p.years}年）`, 'text'), T(p.coef, 'coef'), T(p.amount, 'num')]);
      });
      r3.push([T('合計', 'sec'), ...Array(5).fill(T('', 'sec')), T(c.items.ippitsu, 'numb')]);
      r3.push([T(`ライプニッツ係数は、${k.fixedLabel || '症状固定'}時の年齢（${c.fixedAge}歳）を基準に年${pct(input.rate)}で計算し、小数第4位に丸めています。`, 'note', 7)]);
      r3.push([]);
    }
  }
  r3.push([T('支払ごとの処理', 'sec', 7)]);
  r3.push(head('支払日', '種類・処理', '支払額（円）', '遅延損害金へ（円）', '元本から（円）', '残元本（円）', '備考'));
  for (const p of pays) r3.push([T(isDate(p.date) ? dateSerial(p.date) : '', 'date'), T(`${p.label}\n${p.step}`, 'text'), T(p.amount, 'num'), T(p.toInterest, 'num'), T(p.toPrincipal, 'num'), T(p.principal, 'num'), T(p.note, 'note')]);
  if (r.subrogation.some((s) => s.type !== 'jinsho')) {
    r3.push([]);
    r3.push([T('社会保険者の代位（求償）', 'sec', 7)]);
    r3.push(head('給付', '支払日', '給付額（円）', '代位取得額（円）', '控除されない額（円）', '', ''));
    for (const s of r.subrogation.filter((x) => x.type !== 'jinsho')) r3.push([T(`${shortLabel(s.type)}（${s.payer}）`, 'text'), T(isDate(s.date) ? dateSerial(s.date) : '', 'date'), T(s.paid, 'num'), T(s.amount, 'num'), T(s.paid - s.amount, 'num')]);
  }
  const cases = [...new Set(input.payments.flatMap((p) => BENEFITS[p.type]?.cases || []))].sort();
  if (cases.length) {
    r3.push([]);
    r3.push([T('根拠とした判例', 'sec', 7)]);
    for (const id of cases) { const c = DATA.cases[id]; if (c) r3.push([T(`${c.court} ${wareki(c.date)}`, 'text'), T([c.caseNo, c.reporter].filter(Boolean).join('・'), 'text', 2), null, T(c.holding, 'text', 4)]); }
  }
  sheets.push({ name: '計算の明細', cols: [20, 24, 14, 16, 22, 16, 34], rows: r3 });
  return sheets;
}
