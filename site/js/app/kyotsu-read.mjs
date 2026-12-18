// 入力済みの共通書式（交通損害賠償事件の共通書式。令和8年5月14日版）を読み、欄（原告側主張等・被告側主張等・試算1〜4）ごとの主張を取り出す。
// kyotsu.mjs の書き込み（buildWrites）の逆。数式のセルは、保存されている計算結果があればそれを使い、
// なければ入力欄から計算し直す（小計・合計・治療費・通院交通費・休業損害・逸失利益）。
import { SHEETS, SIDES, HEIR_SHEETS } from './kyotsu.mjs';
import { computeDetail, emptyDetail, emptyCase, MAX, migrateSequela } from './detail.mjs';
import { serialDate } from './xlsx.mjs';
import { legalRate } from './model.mjs';
import { BENEFITS } from '../engine/engine.mjs';
import { emptyProperty, PROP_ROWS, ADDBACK_LABEL } from './property.mjs';
import { HEIR_SHAPE, HEIR_PER_SHEET } from './heirs.mjs';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const str = (v) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v) : String(v).trim());
const ym = (v) => (isNum(v) ? serialDate(v).slice(0, 7) : /^\d{4}[-/]\d{1,2}/.test(str(v)) ? str(v).replace('/', '-').slice(0, 7) : '');
// 共通書式に初めから入っている例示の文字（入力ではない）
const isBoiler = (t) => /^【例】/.test(t) || /^(治療費等集計表|休業損害計算欄|逸失利益算定欄)のとおり$/.test(t);
const pctStr = (v) => (isNum(v) ? String(Math.round(v * 10000) / 100) : '');

// 共通書式の損害項目の行（損害額一覧表）
export const ROWS = {
  bills: 7, brace: 8, hospMisc: 9, hospCare: 10, transport: 11,
  medicalOther: [12, MAX.medicalOther], care: [22, MAX.care], otherActive: [31, MAX.otherActive],
  kyugyo: 37, ippitsu: 38, otherPassive: [39, MAX.otherPassive], solatium: [44, MAX.solatium],
};
// 損害の填補等（56〜67 行）の、決まった行の名前
const PAY_LABELS = { 56: '任意保険金（治療費）', 57: '任意保険金（その他）', 58: '労災保険金等', 59: '人身傷害保険金', 60: '自賠責保険金' };

// シートのセルを読む関数を作る。共通書式の「原告側の欄をそのまま写す」式（IF($F8="","",$F8) など）は写し元をたどる
function reader(sheets) {
  const get = (sheet, ref, depth = 0) => {
    const c = sheets[sheet]?.[ref];
    if (!c) return { v: null, known: true };
    if (!c.f) return { v: c.v, known: true };
    // 同じ行の別の欄を写す式だけをたどる（他の行・計算を参照する式は、保存されている計算結果を使う）
    const m = /^IF\(\$?([A-Z]+)\$?(\d+)="","",\$?\1\$?\2\)$/.exec(c.f) || /^\$?([A-Z]+)\$?(\d+)$/.exec(c.f);
    if (m && m[2] === /\d+$/.exec(ref)[0] && depth < 5) return get(sheet, `${m[1]}${m[2]}`, depth + 1);
    return { v: c.v, known: c.v !== null, formula: true };
  };
  return { get, val: (sheet, ref) => get(sheet, ref).v, raw: (sheet, ref) => sheets[sheet]?.[ref] || null };
}

// 事案の概要
export function readCase(sheets) {
  const { val } = reader(sheets);
  // 共通書式に初めから入っている例示の文字（「●」を含むもの、「※プルダウンで選択」など）は、入力がないものとして扱う
  const C = (ref) => { const v = val(SHEETS.case, ref); return typeof v === 'string' && (/●/.test(v) || /^※/.test(v.trim()) || v.trim() === '原告(ら)代理人') ? null : v; };
  const k = emptyCase();
  k.caseNo = str(C('D3'));
  k.author = str(C('O4'));
  k.plaintiff = str(C('D4')).replace(/^原告[\s　]*/, '').replace(/^○○$/, '');
  k.defendant = str(C('D5')).replace(/^被告[\s　]*/, '').replace(/^○○$/, '');
  const t = C('F11');
  if (isNum(t) && t > 0 && t < 1) { const m = Math.round(t * 1440); k.time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  k.place = str(C('I11')); k.evidence = str(C('N11')); k.scene = str(C('E12'));
  k.vehicles = [];
  for (let i = 0; i < MAX.vehicles; i++) {
    const r = 13 + i * 2;
    const v = { side: str(C(`E${r}`)), type: str(C(`F${r}`)), regNo: str(C(`K${r}`)), driver: str(C(`G${r + 1}`)), owner: str(C(`K${r + 1}`)) };
    if (v.type || v.regNo) k.vehicles.push(v);
  }
  k.manner = str(C('E23'));
  k.liability = [];
  for (let i = 0; i < MAX.liability; i++) {
    const r = 27 + i * 2;
    const l = { subject: str(C(`D${r}`)), basis: str(C(`E${r}`)), detail: str(C(`E${r + 1}`)), evidence: str(C(`N${r}`)) };
    if (l.detail || l.evidence) k.liability.push(l);
  }
  k.birth = isNum(C('I38')) ? serialDate(C('I38')) : '';
  k.job = str(C('I39')); k.injury = str(C('E40'));
  k.treatments = [];
  for (let i = 0; i < MAX.treatments; i++) {
    const r = 42 + i;
    const t2 = { name: str(C(`E${r}`)), kind: str(C(`I${r}`)) || '通院', start: isNum(C(`J${r}`)) ? serialDate(C(`J${r}`)) : '', end: isNum(C(`K${r}`)) ? serialDate(C(`K${r}`)) : '' };
    if (t2.name) k.treatments.push(t2);
  }
  k.fixedLabel = str(C('D69')) === '死亡日' ? '死亡日' : '症状固定日';
  k.fixedDate = isNum(C('E69')) ? serialDate(C('E69')) : '';
  k.sequelae = [];
  for (let i = 0; i < MAX.sequelae; i++) {
    const r = 72 + i;
    const jibai = str(C(`I${r}`)), claim = str(C(`K${r}`));
    const q = migrateSequela({ part: str(C(`E${r}`)), jibai: jibai === '●級●号' ? '' : jibai, claim, same: !!jibai && claim === jibai });
    if (q.same) { q.claimCode = ''; q.claimNo = ''; }
    if (q.part || q.jibaiCode || q.claimCode) k.sequelae.push(q);
  }
  k.sequelaeClaim = str(C('F78')); k.other = str(C('E79'));
  // 共通書式に初めから入っている例示の値（事故日 2023/1/1・12時、生年月日 1999/1/1、症状固定日 2024/1/1）は、入力がないものとして扱う
  const DEFAULTS = { E11: 44927, F11: 0.5, I38: 36161, E69: 45292 };
  const isDefault = (ref) => C(ref) === DEFAULTS[ref];
  if (isDefault('F11')) k.time = '';
  if (isDefault('I38')) k.birth = '';
  if (isDefault('E69')) k.fixedDate = '';
  const accidentDate = isNum(C('E11')) && !isDefault('E11') ? serialDate(C('E11')) : '';
  const hasData = !!(k.place || k.manner || k.birth || k.injury || k.treatments.length || k.fixedDate || accidentDate || k.caseNo || k.plaintiff || k.defendant);
  return { case: k, accidentDate, hasData };
}

// 1 つの欄（原告側主張等など）を読む
export function readSide(sheets, side, kase, accidentDate) {
  const S = SIDES[side];
  const { get, val } = reader(sheets);
  const D = (ref) => get(SHEETS.damages, ref);
  const Dv = (ref) => val(SHEETS.damages, ref);
  const B = (ref) => get(SHEETS.bills, ref);
  const Bv = (ref) => val(SHEETS.bills, ref);
  const d = emptyDetail();
  d.enabled = true;
  const amt = (row) => D(`${S.amount}${row}`);
  // 理由等は、入力された文字だけを読む（給付額を表示する式などは除く）
  const reason = (row) => { const c = D(`${S.reason}${row}`); if (c.formula) return ''; const t = str(c.v); return isBoiler(t) ? '' : t; };
  const evidence = (row) => (S.evidence ? str(Dv(`${S.evidence}${row}`)) : '');

  // 治療費等集計表（医療機関・年月・日数は全員共通の列、金額・備考は欄ごと）
  for (let r = 8; r < 8 + MAX.bills; r++) {
    const a = Bv(`${S.bill}${r}`);
    const hospital = str(Bv(`D${r}`));
    if (!isNum(a) && !hospital) continue;
    d.bills.push({ hospital, ym: ym(Bv(`E${r}`)), inDays: isNum(Bv(`F${r}`)) && Bv(`F${r}`) ? String(Bv(`F${r}`)) : '', outDays: isNum(Bv(`G${r}`)) && Bv(`G${r}`) ? String(Bv(`G${r}`)) : '', amount: isNum(a) ? String(a) : '', evidence: S.billEvidence ? str(Bv(`${S.billEvidence}${r}`)) : '', note: str(Bv(`${S.billNote}${r}`)) });
  }
  const transportAmounts = [];
  for (let r = 111; r < 111 + MAX.transport; r++) {
    const hospital = str(Bv(`D${r}`));
    const oneWay = Bv(`E${r}`);
    const a = B(`${S.bill}${r}`);
    if (!hospital && !isNum(oneWay) && !isNum(a.v)) continue;
    const g = sheets[SHEETS.bills]?.[`G${r}`];
    const note = str(Bv(`${S.billNote}${r}`));
    const car = /自家用車 片道([\d.]+)km × ([\d.]+)円\/km/.exec(note);
    d.transport.push({
      hospital, method: car ? '自家用車' : '公共交通機関', oneWay: car ? '' : (isNum(oneWay) ? String(oneWay) : ''), km: car ? car[1] : '', perKm: car ? car[2] : '',
      days: g && !g.f && isNum(g.v) ? String(g.v) : '', evidence: S.billEvidence ? str(Bv(`${S.billEvidence}${r}`)) : '', note: note.replace(/自家用車 片道[\d.]+km × [\d.]+円\/km。?/, ''),
    });
    transportAmounts.push(isNum(a.v) && !a.formula ? a.v : null);   // 欄に直接書かれた金額（原告側の欄は式）
  }

  // 損害項目
  const one = (row) => { const a = amt(row); return { amount: isNum(a.v) ? a.v : null, known: a.known, reason: reason(row), evidence: evidence(row) }; };
  const items = {};
  for (const key of ['bills', 'brace', 'hospMisc', 'hospCare', 'transport', 'kyugyo', 'ippitsu']) items[key] = one(ROWS[key]);
  const list = (key, labelKey = 'label') => {
    const [first, max] = ROWS[key];
    const out = [];
    for (let i = 0; i < max; i++) {
      const r = first + i;
      const a = amt(r);
      const label = str(Dv(`E${r}`));
      if (!isNum(a.v)) continue;
      out.push({ row: r, [labelKey]: label, amount: String(a.v), reason: reason(r), evidence: evidence(r) });
    }
    return out;
  };
  d.medicalOther = list('medicalOther');
  d.care = list('care');
  d.otherActive = list('otherActive');
  d.otherPassive = list('otherPassive');
  d.solatium = list('solatium', 'kind');
  if (items.brace.amount !== null) d.brace = { amount: String(items.brace.amount), reason: items.brace.reason, evidence: items.brace.evidence };
  // 入院雑費・入院付添費は、理由等が「1,500円×16日」の形なら日額・日数に戻す
  for (const key of ['hospMisc', 'hospCare']) {
    const it = items[key];
    if (it.amount === null) continue;
    const m = /([\d,]+)円\s*[×x＊*]\s*(\d+)日/.exec(it.reason);
    if (m && Number(m[1].replace(/,/g, '')) * Number(m[2]) === it.amount) d[key] = { daily: m[1].replace(/,/g, ''), days: m[2], reason: it.reason.replace(m[0], '').replace(/^[。、\s]+|[。、\s]+$/g, ''), evidence: it.evidence };
    else d.medicalOther.push({ row: ROWS[key], label: key === 'hospMisc' ? '入院雑費' : '入院付添費', amount: String(it.amount), reason: it.reason, evidence: it.evidence });
  }

  // 休業損害計算欄（116〜130 行）
  d.kyugyo = { periods: [], reason: items.kyugyo.reason, evidence: items.kyugyo.evidence };
  for (let i = 0; i < 3; i++) {
    const r = 116 + i * 5;
    const end = Dv(`${S.end}${r}`), daily = Dv(`${S.amount}${r + 1}`), mode = str(Dv(`E${r + 2}`)) === '休業日数' ? '休業日数' : '休業期間';
    const days = D(`${S.amount}${r + 2}`), rate = Dv(`${S.amount}${r + 3}`);
    d.kyugyo.periods.push({ end: isNum(end) && isNum(daily) ? serialDate(end) : '', daily: isNum(daily) ? String(daily) : '', mode, days: mode === '休業日数' && isNum(days.v) ? String(days.v) : '', rate: isNum(rate) ? pctStr(rate) : '' });
  }
  // 逸失利益算定欄（135〜160 行）
  d.ippitsu = { periods: [], reason: items.ippitsu.reason, evidence: items.ippitsu.evidence };
  for (let i = 0; i < 3; i++) {
    const r = 135 + i * 9;
    const inc = Dv(`${S.amount}${r}`), loss = Dv(`${S.amount}${r + 1}`), living = Dv(`${S.amount}${r + 2}`), endAge = Dv(`${S.amount}${r + 4}`);
    d.ippitsu.periods.push({ income: isNum(inc) ? String(inc) : '', lossRate: isNum(loss) ? pctStr(loss) : '', livingRate: isNum(living) ? pctStr(living) : '', endAge: isNum(endAge) && isNum(inc) ? String(endAge) : '' });
  }

  // 計算し直す（式の計算結果が保存されていないとき）
  const rate = legalRate(accidentDate) ?? 0.03;
  const comp = computeDetail(d, kase, { accidentDate, rate });
  const pick = (it, computed) => (it.amount !== null ? it.amount : computed || null);
  const transportSum = d.transport.reduce((s, t, i) => s + (transportAmounts[i] ?? comp.transportRows[i]?.amount ?? 0), 0);
  const amounts = {
    bills: pick(items.bills, comp.items.bills), brace: items.brace.amount, hospMisc: items.hospMisc.amount, hospCare: items.hospCare.amount,
    transport: pick(items.transport, transportSum), kyugyo: pick(items.kyugyo, comp.items.kyugyo), ippitsu: pick(items.ippitsu, comp.items.ippitsu),
  };

  // 一覧（行の順）
  const rows = [];
  const push = (row, label, amount, it = {}) => rows.push({ row, label, amount, reason: it.reason || '', evidence: it.evidence || '' });
  push(7, '治療費・文書料', amounts.bills, items.bills);
  push(8, '装具・器具等購入費', amounts.brace, items.brace);
  push(9, '入院雑費', amounts.hospMisc, items.hospMisc);
  push(10, '入院付添費', amounts.hospCare, items.hospCare);
  push(11, '通院交通費', amounts.transport, items.transport);
  const labelOf = (r, fallback) => str(Dv(`E${r}`)) || fallback;
  const listRows = (key, fallback) => { const [first, max] = ROWS[key]; for (let r = first; r < first + max; r++) { const a = amt(r); if (isNum(a.v)) push(r, labelOf(r, fallback), a.v, { reason: reason(r), evidence: evidence(r) }); } };
  listRows('medicalOther', 'その他の療養費');
  listRows('care', '介護費');
  listRows('otherActive', 'その他積極損害');
  push(37, '休業損害', amounts.kyugyo, items.kyugyo);
  push(38, '逸失利益', amounts.ippitsu, items.ippitsu);
  listRows('otherPassive', 'その他消極損害');
  listRows('solatium', '慰謝料');
  const damageRows = rows.filter((x) => x.amount !== null && x.amount !== undefined);
  const subtotal = damageRows.reduce((s, x) => s + x.amount, 0);
  const pre = Dv(`${S.amount}50`), neg = Dv(`${S.amount}53`);
  // 減額の欄（51・54 行）に値が書かれていれば（このアプリが費目ごとに計算した額など）それを使い、なければ共通書式の式（減額の円未満を切り捨て）で計算する
  const red51 = amt(51), red54 = amt(54);
  const afterPre = subtotal + (isNum(red51.v) ? red51.v : -Math.floor(subtotal * (isNum(pre) ? pre : 0)));
  const afterNeg = afterPre + (isNum(red54.v) ? red54.v : -Math.floor(afterPre * (isNum(neg) ? neg : 0)));
  const pays = [];
  let paysKnown = true;
  for (let r = 56; r <= 67; r++) {
    const a = amt(r);
    if (!isNum(a.v)) continue;
    if (a.v === 0) continue;
    pays.push({ row: r, label: PAY_LABELS[r] || str(Dv(`E${r}`)) || '損害の填補', amount: a.v, reason: reason(r) });
  }
  // 労災・人傷の欄（58・59 行）は共通書式の自動計算。計算結果が保存されていなければ、
  // 労災等の給付額（165〜172 行）・人傷保険金（185 行）の入力がないときだけ 0 と分かる
  const blockEmpty = (rows) => rows.every((r) => !isNum(Dv(`${S.amount}${r}`)) || Dv(`${S.amount}${r}`) === 0);
  if (amt(58).formula && !amt(58).known && !blockEmpty([165, 166, 167, 168, 169, 170, 171, 172])) paysKnown = false;
  if (amt(59).formula && !amt(59).known && !blockEmpty([185])) paysKnown = false;
  // 既払金として取り込むための支払（種類・金額。分かれば支払日）
  //   このアプリが書いた共通書式なら、理由等の「YYYY-MM-DD 支払 X円（うち遅延損害金 …、元本 Y円）」から支払ごとに戻す
  const payments = [];
  const fromNote = (row, type, extra = {}) => {
    const a = amt(row);
    if (!isNum(a.v) || a.v === 0) return;
    const note = reason(row);
    let principalInNotes = 0;
    for (const m of note.matchAll(/(\d{4}-\d{2}-\d{2}) 支払 ([\d,]+)円（(?:うち遅延損害金 [\d,]+円、元本 ([\d,]+)円|元本に充当(?:・([^）]+))?)）/g)) {
      const paid = Number(m[2].replace(/,/g, ''));
      // 充当の方法（このアプリが書いたもの）
      const application = m[3] ? 'legal' : /確定遅延損害金/.test(m[4] || '') ? 'principal_plus_interest' : /請求しない/.test(m[4] || '') ? 'principal_waive' : /法定充当/.test(m[4] || '') ? 'legal' : '';
      payments.push({ type, date: m[1], amount: paid, application, ...extra });
      principalInNotes += m[3] ? Number(m[3].replace(/,/g, '')) : paid;
    }
    // 人傷会社の立替払（人傷保険金額を超える分）は人傷保険金の支払に含まれるので、自賠責の支払からは除く
    const fromJinsho = /人(?:身傷害保険|傷)会社の立替払のうち元本 ([\d,]+)円/.exec(note);
    const rest = -a.v - principalInNotes - (fromJinsho ? Number(fromJinsho[1].replace(/,/g, '')) : 0);   // 理由等に出てこない支払（遅延損害金に充当していないもの）は、元本からの控除額＝支払額
    if (rest > 0) payments.push({ type, date: '', amount: rest, ...extra });
  };
  fromNote(56, 'nini', { niniKind: 'treatment' });
  fromNote(57, 'nini', { niniKind: 'other' });
  fromNote(60, 'jibai');
  // 労災等の給付額（165〜172 行）、人傷保険金の支払額（185 行）
  // 170 行（障害（遺族）基礎年金・厚生年金）は、死亡事案（症状固定日の欄が死亡日）なら遺族年金、それ以外は障害年金として読む
  const ROSAI = { 165: 'rosai_ryoyo', 166: 'rosai_kyugyo', 167: 'rosai_shogai', 169: 'rosai_kaigo', 170: kase?.fixedLabel === '死亡日' ? 'pension_izoku' : 'pension', 172: 'rosai_izoku' };
  for (const [row, type] of Object.entries(ROSAI)) { const v = Dv(`${S.amount}${row}`); if (isNum(v) && v > 0) payments.push({ type, date: '', amount: v }); }
  const js = Dv(`${S.amount}185`);
  if (isNum(js) && js > 0) payments.push({ type: 'jinsho', date: '', amount: js });
  // 61〜67 行（共通書式に欄のない給付）。項目名から種類を決める
  for (let row = 61; row <= 67; row++) {
    const a = amt(row);
    if (!isNum(a.v) || a.v === 0) continue;
    const label = str(Dv(`E${row}`));
    if (/将来の給付見込み/.test(reason(row))) continue;   // 介護保険の将来分の見込み（U12 案B）は既払金ではない
    const type = Object.keys(BENEFITS).find((k2) => BENEFITS[k2].label.replace(/（.*$/, '') === label) || 'social_unspecified';
    const m = /(\d{4}-\d{2}-\d{2}) 給付 ([\d,]+)円/.exec(reason(row));
    payments.push({ type, date: m ? m[1] : '', amount: m ? Number(m[2].replace(/,/g, '')) : -a.v, note: type === 'social_unspecified' ? label : '' });
  }
  const attorney = Dv(`${S.amount}73`);
  const others = [70, 71, 72].map((r) => Dv(`${S.amount}${r}`)).filter(isNum).reduce((s, x) => s + x, 0);
  const afterPay = paysKnown ? afterNeg + pays.reduce((s, p) => s + p.amount, 0) : null;
  const total = afterPay === null ? null : afterPay + others + (isNum(attorney) ? attorney : 0);
  // その欄に直接入力されたもの（式で原告側の欄を写しているだけの欄は、入力なしとする）
  const ownNum = (sheet, col, rows) => rows.some((r) => { const c = sheets[sheet]?.[`${col}${r}`]; return c && !c.f && isNum(c.v) && c.v !== 0; });
  const range = (a, b2) => Array.from({ length: b2 - a + 1 }, (_, i) => a + i);
  const hasData = ownNum(SHEETS.damages, S.amount, [...range(7, 49), ...range(56, 73)]) || ownNum(SHEETS.damages, S.amount, [117, 122, 127, 135, 144, 153])
    || ownNum(SHEETS.bills, S.bill, range(8, 104)) || range(7, 73).some((r) => reason(r));
  const prop = readProperty(sheets, side);
  return {
    side, label: S.label, hasData: hasData || prop.hasData, prop, detail: d, rows, subtotal,
    predisposition: isNum(pre) ? pre : 0, negligence: isNum(neg) ? neg : 0, afterPre, afterNeg,
    pays, paysKnown, afterPay, payments, attorney: isNum(attorney) ? attorney : 0, total,
  };
}

// 物的損害の欄（76〜105 行）を読む。このアプリが書いた理由等（「8,000円×10日」など）からは、日額・日数などに戻す
export function readProperty(sheets, side) {
  const S = SIDES[side];
  const { get, val } = reader(sheets);
  const D = (ref) => get(SHEETS.damages, ref);
  const Dv = (ref) => val(SHEETS.damages, ref);
  const amt = (row) => { const v = D(`${S.amount}${row}`).v; return isNum(v) ? v : null; };
  const reason = (row) => { const c = D(`${S.reason}${row}`); if (c.formula) return ''; const t = str(c.v); return isBoiler(t) ? '' : t; };
  const evidence = (row) => (S.evidence ? str(Dv(`${S.evidence}${row}`)) : '');
  const yenNum = (t) => Number(String(t).replace(/,/g, ''));
  const p = emptyProperty();
  const rows = [];
  const daily = (target, a, why) => {
    const m = /([\d,]+)円\s*[×x＊*]\s*(\d+)日/.exec(why);
    if (m && yenNum(m[1]) * Number(m[2]) === a) { target.daily = String(yenNum(m[1])); target.days = m[2]; target.reason = why.replace(m[0], '').replace(/^[。、\s]+|[。、\s]+$/g, ''); } else { target.amount = String(a); target.reason = why; }
  };
  for (let r = PROP_ROWS.repair; r <= PROP_ROWS.freeLast; r++) {
    const a = amt(r), why = reason(r), ev = evidence(r);
    const label = str(Dv(`E${r}`)) || (r === PROP_ROWS.repair ? '車両修理費' : r === PROP_ROWS.tow ? 'レッカー費用' : r === PROP_ROWS.rental ? '代車費用' : '');
    if ((a === null || a === 0) && !why) continue;
    rows.push({ row: r, label, amount: a, reason: why, evidence: ev });
    if (r === PROP_ROWS.repair) {
      const tl = /経済的全損のため計上しない（修理費 ([\d,]+)円/.exec(why);
      if (tl) { p.repair.amount = String(yenNum(tl[1])); p.totalLoss.mode = 'yes'; } else { p.repair.amount = a ? String(a) : ''; p.repair.reason = why; }
      p.repair.evidence = ev;
    } else if (r === PROP_ROWS.tow) Object.assign(p.tow, { amount: a ? String(a) : '', reason: why, evidence: ev });
    else if (r === PROP_ROWS.rental) { daily(p.rental, a || 0, why); p.rental.evidence = ev; }
    else if (label === '買換差額') {
      const m = /車両時価額 ([\d,]+)円(?:−売却代金 ([\d,]+)円)?/.exec(why);
      p.totalLoss.mode = 'yes';
      if (m) { p.totalLoss.market = String(yenNum(m[1])); p.totalLoss.salvage = m[2] ? String(yenNum(m[2])) : ''; } else { p.totalLoss.market = String(a || 0); p.totalLoss.reason = why; }
      p.totalLoss.evidence = ev;
    } else if (label === '登録手続関係費') p.totalLoss.buyCost = String(a || 0);
    else if (label === '評価損') {
      const m = /修理費 ([\d,]+)円×([\d.]+)%/.exec(why);
      if (m && Math.floor(yenNum(m[1]) * Number(m[2]) / 100 + 1e-9) === a) p.hyoka.percent = m[2]; else { p.hyoka.amount = String(a || 0); p.hyoka.reason = why; }
      p.hyoka.evidence = ev;
    } else if (label === '休車損') { daily(p.kyusha, a || 0, why); p.kyusha.evidence = ev; }
    else p.extra.push({ label, amount: a === null ? '' : String(a), reason: why, evidence: ev, cover: '' });
  }
  const rate = Dv(`${S.amount}${PROP_ROWS.rate}`);
  p.negligencePercent = isNum(rate) && rate ? pctStr(rate) : '';
  const ins = amt(PROP_ROWS.insurance), insPaid = Dv(`${S.reason}${PROP_ROWS.insurance}`);
  if (isNum(insPaid) && insPaid > 0) p.insurance.paid = String(insPaid);
  else if (ins) p.insurance.paid = String(-ins);
  if (S.evidence) p.insurance.evidence = str(Dv(`${S.evidence}${PROP_ROWS.insurance}`));
  const paid = [];
  let addBack = 0;
  for (let r = PROP_ROWS.paidFirst; r <= PROP_ROWS.paidLast; r++) {
    const a = amt(r);
    if (!a) continue;
    const label = str(Dv(`E${r}`)) || '既払金';
    // 車両保険金のうち過失割合分への充当（このアプリが書いた書き戻しの行）は、既払金ではない
    if (label === ADDBACK_LABEL || /^車両保険金のうち/.test(label)) { addBack += a; continue; }
    paid.push({ row: r, label, amount: a });
    p.paid.push({ label, amount: String(-a), date: '', note: '' });
  }
  const att = amt(PROP_ROWS.attorney);
  if (att) p.attorney = String(att);
  const subtotal = rows.reduce((t, x) => t + (x.amount || 0), 0);
  const negligence = Math.floor(subtotal * (isNum(rate) ? rate : 0) + 1e-9);
  const insNet = (ins || 0) + addBack;   // 車両保険金の行と書き戻しの行を合わせた控除額（保険会社が代位する額）
  const afterPay = subtotal - negligence + insNet + paid.reduce((t, x) => t + x.amount, 0);
  const ownNum = (rs) => rs.some((r) => { const c = sheets[SHEETS.damages]?.[`${S.amount}${r}`]; return c && !c.f && isNum(c.v) && c.v !== 0; });
  const hasData = ownNum([...Array.from({ length: PROP_ROWS.freeLast - PROP_ROWS.repair + 1 }, (_, i) => PROP_ROWS.repair + i), PROP_ROWS.insurance, PROP_ROWS.paidFirst, PROP_ROWS.paidFirst + 1, PROP_ROWS.paidFirst + 2, PROP_ROWS.paidLast, PROP_ROWS.attorney]);
  return { hasData, property: p, rows, subtotal, negligenceRate: isNum(rate) ? rate : 0, negligence, insurance: insNet, insurancePaid: isNum(insPaid) ? insPaid : null, paid, afterPay, attorney: att || 0, total: afterPay + (att || 0) };
}

// 共通書式全体を読む：{ case, accidentDate, caseHasData, sides: { plaintiff: …, … } }
export function readKyotsu(sheets) {
  const c = readCase(sheets);
  const sides = {};
  for (const side of Object.keys(SIDES)) sides[side] = readSide(sheets, side, c.case, c.accidentDate);
  return { case: c.case, accidentDate: c.accidentDate, caseHasData: c.hasData, sides, heirs: readHeirs(sheets) };
}

// 相続等一覧表（死亡事案）の相続人：氏名・続柄・相続分（E〜G 列の 5〜12 行）と、固有の損害（24〜28 行。相続人ごとの列 F〜M）
const toFraction = (x) => {
  if (!isNum(x) || x <= 0) return '';
  for (let d = 1; d <= 1000; d++) { const n = Math.round(x * d); if (Math.abs(n / d - x) < 1e-9) return d === 1 ? String(n) : `${n}/${d}`; }
  return String(x);
};
export function readHeirs(sheets) {
  const { val } = reader(sheets);
  const cols = ['F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'];
  const heirs = [];
  // 相続等一覧表と、その複製（(2)、(3)…）を順に読む
  for (const sheet of HEIR_SHEETS) {
    if (!sheets[sheet]) continue;
    const H = (ref) => val(sheet, ref);
    for (let i = 0; i < HEIR_PER_SHEET; i++) {
      const name = str(H(`E${5 + i}`));
      const share = H(`G${5 + i}`);
      if (!name && !isNum(share)) continue;
      const h = { ...HEIR_SHAPE, key: `h${heirs.length + 1}`, name, relation: /プルダウン/.test(str(H(`F${5 + i}`))) ? '' : str(H(`F${5 + i}`)), share: isNum(share) ? toFraction(share) : str(share) };
      let own = 0, other = 0; const labels = [];
      for (let r = 24; r <= 28; r++) {
        const a = H(`${cols[i]}${r}`);
        if (!isNum(a) || !a) continue;
        const label = str(H(`E${r}`));
        if (/慰謝料/.test(label)) own += a; else { other += a; if (label) labels.push(label); }
      }
      if (own) h.own = String(own);
      if (other) { h.ownOther = String(other); h.ownOtherLabel = labels.join('・'); }
      heirs.push(h);
    }
  }
  return heirs;
}

// 書き込み（buildWrites の cells）を、読み込んだシートの写しに当てる（自分の入力を同じ読み方で比べるため）
//   式のセルの計算結果は消す（自分の入力から計算し直させる）
export function applyWrites(sheets, cellsBySheet) {
  const out = {};
  for (const [name, cells] of Object.entries(sheets)) {
    if (!cells) { out[name] = cells; continue; }
    out[name] = {};
    for (const [ref, c] of Object.entries(cells)) out[name][ref] = c.f ? { v: null, f: c.f } : c;
  }
  for (const [name, writes] of Object.entries(cellsBySheet)) {
    if (!out[name]) continue;
    for (const w of writes) out[name][w.cell] = { v: w.value === '' ? null : w.value, f: null };
  }
  return out;
}
