// 画面の入力（state）と計算エンジンの橋渡し。DOM を使わないので、テストからも読める。
import { compute, allocateJibaiCap, allocateFund, BENEFITS, GROUPS, DEFAULT_OPTIONS } from '../engine/engine.mjs';
import { DATA } from '../data.mjs';
import { yen } from './charts.mjs';
import { pct, wareki, nextDay } from './format.mjs';
import { emptyCase, emptyDetail, mergeDamages, computeDetail, TRANSPORT_METHODS, migrateSequela, GRADE_CODES } from './detail.mjs';
import { EXAMPLE_DETAILS } from './examples-detail.mjs';
import { emptyProperty, TOTAL_LOSS_MODES, propertyInUse, PROP_KINDS, propertyOf } from './property.mjs';
import { emptyDeath, HEIR_SHAPE, HEIR_MAX, deathActive, heirState, estateState, shareCheck, parseShare, byShare } from './heirs.mjs';

export const VERSION = 3;   // 2：U8 の初期値を案B に（最判令和8年12月15日）。3：年金を障害年金と遺族年金に分けた

export function emptyState() {
  return {
    version: VERSION,
    meta: { title: '', memo: '' },
    basic: {
      accidentDate: '', ratePercent: '', endDate: '',
      predispositionPercent: '', negligencePercent: '',
      jinshoLimit: '', jinshoCourtStandard: '', jinshoJibaiStandard: '', predispositionClause: false,
    },
    damages: [{ group: 'medical', label: '', amount: '' }],
    payments: [],
    options: {
      ...pick(DEFAULT_OPTIONS, ['U1', 'U2', 'U6', 'U9', 'U10', 'application', 'dayCount', 'rounding']),
      // 自賠責の充当の初期値：元本に充当し、充当額の遅延損害金は請求しない（共通書式での実務の扱いに合わせる）。
      //   判例（最判平成16年12月20日）どおりの法定充当は、計算方法の「自賠責の充当（初期値）」か、支払ごとの「充当の方法」で選ぶ
      application: 'principal_waive',
      // 任意保険の内払の充当の初期値：元本に充当し、充当額の遅延損害金は請求しない（元本充当・遅延損害金免除の黙示の合意を認める扱い）
      applicationNini: 'principal_waive',
      U8: 'B', U11: 'A', U12: 'A', U13: 'A', attorneyMode: 'none', attorneyPercent: '10', attorneyAmount: '',
    },
    recovery: { jibaiKind: 'none', jibaiLimit: '', jibaiAlreadyPaid: '', fund: '' },
    case: emptyCase(),
    detail: emptyDetail(),
    propertyDamages: [],         // 物損（費目ごとの金額）：{ kind（PROP_KINDS）, label, amount, cover（車両保険の対象。''＝U13 の案による、'yes'／'no'） }
    property: emptyProperty(),   // 物損（共通書式の物的損害の欄に沿った入力と、車両保険金・既払金・弁護士費用）
    death: emptyDeath(),         // 死亡事案：被相続人と相続人（相続分・固有の損害）。相続人ごとに計算し直す
    kyotsu: { side: 'plaintiff', override: true, remarks: true, writeCase: true },
  };
}

// 損害額：詳しい入力（共通書式に沿った入力）を使うときは、そこから費目ごとの額を作る
// 計算に使う損害。共通書式に沿った入力を使うときは、費目ごとに、詳しい入力があればそれを、
// なければ「費目ごとの金額」の入力を使う（mergeDamages）
export function mergedOf(state) {
  return mergeDamages(state.detail, state.damages, state.case, { accidentDate: state.basic.accidentDate, rate: rateOf(state) ?? 0 });
}
export function damagesOf(state) {
  if (!state.detail?.enabled) return state.damages;
  const m = mergedOf(state);
  return [...m.detail, ...m.simple];
}

function pick(o, keys) { return Object.fromEntries(keys.map((k) => [k, o[k]])); }

// 「1,234,567」「１２３」なども受け付ける
export function num(v) {
  if (v === null || v === undefined) return NaN;
  const s = String(v).replace(/[０-９．－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[,，\s円]/g, '');
  if (s === '') return NaN;
  return Number(s);
}
const amount = (v) => { const n = num(v); return Number.isFinite(n) ? Math.round(n) : 0; };
const percent = (v) => { const n = num(v); return Number.isFinite(n) ? n / 100 : 0; };

// 事故日の法定利率（民法404条・419条1項）。分からない期間は null
export function legalRate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null;
  for (const p of DATA.legalRates.periods) {
    if ((!p.from || date >= p.from) && (!p.to || date <= p.to)) return p.rate;
  }
  return null;
}

export function jibaiLimitOf(kind) {
  const L = DATA.jibaiLimits;
  if (kind === 'injury') return L.injury;
  if (kind === 'death') return L.death;
  if (kind === 'care1') return L.care_required['1'];
  if (kind === 'care2') return L.care_required['2'];
  const m = /^grade(\d+)$/.exec(kind || '');
  if (m) return L.other_disability[m[1]];
  return null;
}

// 入力の不足・矛盾。errors があるときは計算しない
export function validate(state) {
  const errors = [], warnings = [];
  const b = state.basic;
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  if (!isDate(b.accidentDate)) errors.push('事故日を入れてください。');
  if (b.endDate && !isDate(b.endDate)) errors.push('計算の基準日の形が正しくありません。');
  if (isDate(b.endDate) && isDate(b.accidentDate) && b.endDate < b.accidentDate) errors.push('計算の基準日が事故日より前です。');
  const rate = rateOf(state);
  if (rate === null) errors.push('遅延損害金の利率を入れてください（事故日から自動で入らない期間です）。');
  for (const [k, label] of [['predispositionPercent', '素因減額'], ['negligencePercent', '過失割合']]) {
    const n = num(b[k]);
    if (b[k] !== '' && !(n >= 0 && n < 100)) errors.push(`${label}は 0 以上 100 未満の % で入れてください。`);
  }
  const ds = damagesOf(state).filter((d) => amount(d.amount) > 0);
  if (!ds.length && propertyInUse(state)) warnings.push('人身損害の入力がないので、人身損害は 0 円として計算しています（物損は「物損（費目ごと）」と「共通書式に沿った入力・書き出し」の画面の「物損」で計算します）。');
  else if (!ds.length) errors.push('損害額を 1 つ以上入れてください。');
  state.payments.forEach((p, i) => {
    if (!amount(p.amount)) return;
    if (!isDate(p.date)) errors.push(`既払金 ${i + 1} の支払日を入れてください。`);
    else if (isDate(b.accidentDate) && p.date < b.accidentDate) errors.push(`既払金 ${i + 1} の支払日が事故日より前です。`);
    if (isDate(p.date) && isDate(b.endDate) && p.date > b.endDate && !BENEFITS[p.type]?.recovery) warnings.push(`既払金 ${i + 1} の支払日が計算の基準日より後です。基準日の遅延損害金はその支払の前の状態で計算します。`);
  });
  if (rate !== null && isDate(b.accidentDate) && b.accidentDate >= DATA.legalRates.unknown_after && b.ratePercent === '') warnings.push('事故日の法定利率はまだ決まっていません。');
  const hasJinsho = state.payments.some((p) => p.type === 'jinsho' && amount(p.amount));
  if (state.payments.some((p) => p.type === 'jinsho_jibai_recovery' && amount(p.amount)) && !hasJinsho) warnings.push('人傷会社の自賠責回収額がありますが、人身傷害保険金がありません。');
  if (hasJinsho && state.payments.some((p) => BENEFITS[p.type]?.social && amount(p.amount))) {
    warnings.push('人身傷害保険金と社会保険給付が並存しています。人傷の代位額は社会保険給付を考えずに裁判基準差額説で計算し、元本の残額を上限にしています（U7。約款の控除条項による調整はアプリ外）。');
  }
  return { errors, warnings };
}

export function rateOf(state) {
  const r = num(state.basic.ratePercent);
  if (Number.isFinite(r) && state.basic.ratePercent !== '') return r / 100;
  return legalRate(state.basic.accidentDate);
}

// 介護保険の将来の給付見込み（将来介護費の行ごと。U12 案B で控除する）
export function careBenefitOf(state) {
  if (!state.detail?.enabled) return 0;
  const m = mergedOf(state);
  if (!m.covered.has('care')) return 0;
  return computeDetail(state.detail, state.case, { accidentDate: state.basic.accidentDate, rate: rateOf(state) ?? 0 }).careBenefitPV;
}

export function toInput(state, u12 = state.options.U12) {
  const b = state.basic;
  const input = {
    accidentDate: b.accidentDate,
    rate: rateOf(state),
    predisposition: percent(b.predispositionPercent),
    negligence: percent(b.negligencePercent),
    predispositionClause: !!b.predispositionClause,
    damages: damagesOf(state).filter((d) => amount(d.amount) > 0).map((d) => ({ item: d.label || GROUPS[d.group], group: d.group, amount: amount(d.amount) })),
    payments: state.payments
      .map((p, i) => ({ date: p.date, type: p.type, amount: amount(p.amount), application: p.application || (p.type === 'nini' ? state.options.applicationNini : undefined) || undefined, _index: i, ...(Array.isArray(p.groups) ? { groups: p.groups } : {}) }))
      .filter((p) => p.amount > 0),
  };
  if (b.endDate) input.endDate = b.endDate;
  // U12 案B：介護保険の将来分の給付見込み（現在の額に直したもの）も、介護保険の給付として控除する。
  //   給付はまだないので、日付は計算の基準日（なければ症状固定日・事故日）とし、既払金の最後に置く
  if (u12 === 'B') {
    const pv = careBenefitOf(state);
    const date = b.endDate || state.case.fixedDate || b.accidentDate;
    if (pv > 0) input.payments.push({ date, type: 'kaigo_hoken', amount: pv, _index: state.payments.length, futureCare: true });
  }
  if (amount(b.jinshoLimit) > 0) input.jinshoLimit = amount(b.jinshoLimit);
  if (amount(b.jinshoCourtStandard) > 0) input.jinshoCourtStandard = amount(b.jinshoCourtStandard);
  if (b.jinshoJibaiStandard !== '' && Number.isFinite(num(b.jinshoJibaiStandard))) input.jinshoJibaiStandard = amount(b.jinshoJibaiStandard);
  return input;
}

export function toOptions(state, override = {}) {
  const o = { ...state.options, ...override };
  const opt = pick(o, ['U1', 'U2', 'U6', 'U9', 'U10', 'application', 'dayCount', 'rounding']);
  if (o.attorneyMode === 'rate') opt.attorneyRate = percent(o.attorneyPercent);
  if (o.attorneyMode === 'amount') opt.attorneyAmount = amount(o.attorneyAmount);
  return opt;
}

// 計算して、画面で使う形にまとめる
export function run(state) {
  if (!deathActive(state)) return runOne(state);
  // 死亡事案：被相続人の欄（相続前の損害。受取人を決めた既払金を除く）と、相続人ごとの計算
  const v = runOne(estateState(state));
  if (!v.ok) return v;
  const check = shareCheck(state.death.heirs);
  // 物損：被相続人の物損の請求額（控除後＋弁護士費用）を相続分で分ける（共通書式の相続等一覧表の物的損害の欄と同じ）
  const pc = propertyInUse(state) ? propertyOf(state) : null;
  const heirs = state.death.heirs.map((h) => {
    const f = parseShare(h.share);
    if (!f) return { heir: h, view: { ok: false, errors: ['相続分を入れてください。'] } };
    const hs = heirState(state, h, damagesOf);
    return { heir: h, state: hs, view: runOne(hs), property: pc ? byShare(pc.total, f) : 0 };
  });
  const warnings = [...v.warnings];
  if (!check.ok) warnings.push(check.message);
  const keys = new Set(state.death.heirs.map((h) => h.key));
  if (state.payments.some((p) => p.heir && !keys.has(p.heir))) warnings.push('既払金の受取人に、相続人の欄にない人があります（その既払金は計算に入れていません）。');
  // 論点は、相続人ごとの計算（遺族年金など、その相続人だけの給付を含む）に関係するものも挙げる
  const relevant = new Set(v.relevant);
  for (const x of heirs) for (const id of x.view.relevant || []) relevant.add(id);
  return { ...v, warnings, relevant, death: { heirs, check, propertyTotal: pc ? pc.total : 0 } };
}

function runOne(state) {
  const v = validate(state);
  if (v.errors.length) return { ...v, ok: false };
  const input = toInput(state);
  const opt = toOptions(state);
  const r = compute(input, opt);
  const view = { ...v, ok: true, input, opt, r };
  const j = r.jinsho;
  if (j && j.jibaiOverRecovered > 0) {
    view.warnings = [...view.warnings, `人傷会社の自賠責回収額（${j.jibaiRecovered.toLocaleString('ja-JP')}円）が、保持できる額の目安（${j.jibaiRetainable.toLocaleString('ja-JP')}円）を ${j.jibaiOverRecovered.toLocaleString('ja-JP')}円 超えています。超える分は、自賠責保険会社から返還を求められることがあります（人傷保険金額を超えて払った事例について東京高判令和7年8月20日）。`];
  }

  // 社会保険者の代位額（自賠責の枠・支払原資の配分に使う）
  const insurerClaims = [];
  for (const s of r.subrogation) {
    if (s.type === 'jinsho') continue;
    const e = insurerClaims.find((x) => x.payer === s.payer);
    if (e) e.amount += s.amount; else insurerClaims.push({ payer: s.payer, amount: s.amount });
  }
  view.insurerClaims = insurerClaims.filter((c) => c.amount > 0);
  view.victimTotal = r.principal + r.attorney + (r.unpaidInterest ?? r.interestArrears) + r.fixedInterest;

  const limit = state.recovery.jibaiKind === 'none' ? 0 : (amount(state.recovery.jibaiLimit) || jibaiLimitOf(state.recovery.jibaiKind));
  if (limit) {
    // 既払額を入れないときは、既払金のうち自賠責からの支払（人傷会社の回収を含む）の合計を使う
    const autoPaid = input.payments.filter((p) => p.type === 'jibai' || p.type === 'jinsho_jibai_recovery').reduce((s, p) => s + p.amount, 0);
    const alreadyPaid = state.recovery.jibaiAlreadyPaid === '' ? autoPaid : amount(state.recovery.jibaiAlreadyPaid);
    view.jibai = {
      limit, alreadyPaid, alreadyPaidAuto: state.recovery.jibaiAlreadyPaid === '',
      ...allocateJibaiCap({ limit, alreadyPaid, victimClaim: r.principal + r.attorney, insurerClaims: view.insurerClaims }),
    };
  }
  const fund = amount(state.recovery.fund);
  if (fund > 0) {
    const args = { fund, victimClaim: view.victimTotal, insurerClaims: view.insurerClaims };
    view.fund = { fund, A: allocateFund({ ...args, mode: 'A' }), B: allocateFund({ ...args, mode: 'B' }) };
  }
  view.relevant = relevantIssueIds(state);
  view.compare = compareOptions(state, input, view.relevant);
  return view;
}

// 書面（共通書式・一覧表）に書くときの、選んだ案の考え方（論点番号・案の記号・アプリ名を使わない言い方）
const POSITION = {
  U1: { A: '労災の休業・障害の給付は消極損害全体から控除', B: '労災の休業・障害の給付は対象期間・費目に対応する損害からのみ控除' },
  U2: { A: '健康保険・介護保険の給付は過失相殺後の損害額から控除', B: '健康保険・介護保険の給付は過失相殺前の損害額から控除' },
  U6: { A: '健康保険・介護保険の給付は不法行為の時に填補されたものとして計算', B: '健康保険・介護保険の給付は給付の時に填補されたものとして計算' },
  U8: { A: '人身傷害保険会社が自賠責保険から受領した額は代位請求の額から控除しない', B: '人身傷害保険会社が自賠責保険から受領した額は、代位取得した損害賠償請求権の額から控除（最判令和8年12月15日）' },
  U9: { A: '遺族年金は過失相殺・素因減額の前に控除（障害年金についての最判令和8年12月18日と同じ扱い）', B: '遺族年金は過失相殺・素因減額の後に控除' },
  U10: { A: '労災の療養給付は治療費にのみ充当', B: '労災の療養給付は治療費のほか入院雑費・付添看護費・通院交通費等の療養関連費にも充当' },
  U11: { A: '保険金支払日の翌日から', B: '保険金支払日から', C: '請求日（訴状送達日）の翌日から', D: '事故日から' },
  U12: { A: '介護保険の給付は支給が確定した分だけを控除', B: '介護保険の将来の給付見込額も控除' },
  U13: { A: '車両保険金は車両損害（修理費等）を填補するものとして計算（東京地判平成29年10月19日・金判1552号55頁参照）', B: '車両保険金は当該事故に係る物的損害の全体を填補するものとして計算（東京高判平成30年4月25日・金判1552号51頁参照）' },
};
export function positionText(id, option) {
  return POSITION[id]?.[option] || (DATA.issues.find((u) => u.id === id)?.options[option] || '').split('：')[0];
}

// 未解決論点の案ごとに結果を比べる（入力に関係する論点だけ）
export const COMPARABLE = ['U1', 'U2', 'U6', 'U9', 'U10', 'U12'];
// 入力した事例に関係する未解決の論点（画面では、これだけを開いて表示する）
// 入力の途中（事故日がないなど）でも判定できるよう、state から直接見る
export function relevantIssueIds(state) {
  const types = new Set(state.payments.filter((p) => amount(p.amount) > 0).map((p) => p.type));
  const has = (...ts) => ts.some((t) => types.has(t));
  const neg = percent(state.basic.negligencePercent) > 0;
  const pre = percent(state.basic.predispositionPercent) > 0;
  const kenpo = has('kenpo_ryoyo', 'kenpo_shobyo', 'kenpo_maiso', 'kaigo_hoken');
  const social = [...types].some((t) => BENEFITS[t]?.social);
  const ids = new Set();
  if (has('rosai_kyugyo', 'rosai_shogai', 'rosai_izoku')) ids.add('U1');
  if (kenpo && neg) ids.add('U2');
  if (amount(state.recovery.fund) > 0) ids.add('U3');
  if (has('jinsho')) { ids.add('U4'); ids.add('U5'); }
  if (kenpo) ids.add('U6');
  if (careBenefitOf(state) > 0) ids.add('U12');
  if (has('jinsho') && social) ids.add('U7');
  if (has('jinsho_jibai_recovery')) ids.add('U8');
  if (has('pension_izoku') && (neg || pre)) ids.add('U9');
  if (has('rosai_ryoyo')) ids.add('U10');
  if (social || has('jinsho')) ids.add('U11');
  if (amount(state.property?.insurance?.paid) > 0) ids.add('U13');
  return ids;
}
function compareOptions(state, input, rel) {
  const rows = [];
  for (const id of COMPARABLE) {
    if (!rel.has(id)) continue;
    const issue = DATA.issues.find((u) => u.id === id);
    const results = Object.keys(issue.options).map((k) => {
      const r = id === 'U12' ? compute(toInput(state, k), toOptions(state)) : compute(input, toOptions(state, { [id]: k }));
      return { option: k, label: issue.options[k], r, principal: r.principal, interest: (r.unpaidInterest ?? r.interestArrears) + r.fixedInterest, interestPaid: r.interestPaid, total: r.principal + r.attorney + (r.unpaidInterest ?? r.interestArrears) + r.fixedInterest };
    });
    rows.push({ id, title: issue.title, pending: issue.pending, selected: state.options[id], results });
  }
  return rows;
}

// 原告ごとの請求額（被害者と人身傷害保険会社が共同原告となって加害者に請求する場合）
//   人傷会社の請求額は、代位の範囲から自賠責からの回収の扱い（U8）を決めた額。弁護士費用は含めない。
//   遅延損害金の起算日は U11。人傷保険金が複数回払われたときは、裁判基準差額説では後の支払から代位が生じるので、
//   請求額を後の支払から順に割り当て、支払ごとに起算日を分ける。
export function plaintiffClaims(view, state) {
  const { r, input } = view;
  const victim = shubunText(view);
  const out = [{ who: '被害者', amount: r.principal + r.attorney + ((input.endDate ? (r.unpaidInterest ?? r.interestArrears) : r.interestArrears)) + r.fixedInterest, text: victim.text, note: victim.note }];
  const j = r.jinsho;
  if (!j) return out;
  const u8 = state.options.U8 === 'A' ? 'A' : 'B';
  const u11 = state.options.U11 || 'A';
  const claim = j.insurerClaim[u8];
  const entries = r.subrogation.filter((s) => s.type === 'jinsho' && s.amount > 0).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.index - a.index));
  const parts = [];
  let left = claim;
  for (const s of entries) {
    if (left <= 0) break;
    const a = Math.min(left, s.amount);
    left -= a;
    parts.push({ amount: a, payDate: s.date, from: u11 === 'C' ? '' : subrogationStart(u11, s.date, input.accidentDate) });
  }
  parts.reverse();
  // 起算日が同じものはまとめる
  const merged = [];
  for (const p of parts) { const m = merged.find((x) => x.from === p.from); if (m) m.amount += p.amount; else merged.push({ ...p }); }
  const rateText = `年${pct(input.rate).replace('%', '')}パーセント`;
  let text;
  if (claim <= 0) text = '請求できる額はありません。';
  else if (u11 === 'C') text = `${yen(claim)}及びこれに対する訴状送達の日の翌日から支払済みまで${rateText}の割合による金員`;
  else if (merged.length === 1) text = `${yen(claim)}及び同額に対する${wareki(merged[0].from)}から支払済みまで${rateText}の割合による金員`;
  else text = `${yen(claim)}及び${merged.map((x) => `うち${yen(x.amount)}に対する${wareki(x.from)}`).join('から、')}から各支払済みまで${rateText}の割合による金員`;
  out.push({
    who: '人身傷害保険会社', amount: claim, text, parts: merged, u8, u11,
    note: `代位の範囲 ${yen(j.subrogationRange)}${j.jibaiRecovered ? `、自賠責からの回収 ${yen(j.jibaiRecovered)}（${positionText('U8', u8)}）` : ''}。弁護士費用は含めていません。`,
  });
  return out;
}

// 保険代位による求償請求の遅延損害金の起算日（U11）
export function subrogationStart(option, payDate, accidentDate) {
  if (option === 'B') return payDate;
  if (option === 'C') return '（請求日・訴状送達日の翌日）';
  if (option === 'D') return accidentDate;
  const d = new Date(`${payDate}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// 名前等を消した状態（誤りの報告・改善の提案に添えるため）
export function anonymize(state) {
  const s = JSON.parse(JSON.stringify(state));
  s.meta = { title: '', memo: '' };
  s.damages.forEach((d) => { d.label = ''; });
  s.payments.forEach((p) => { p.note = ''; });
  // 事案の概要：名前・場所・事故の状況など、事件を特定できる文字を消す（日付・金額・等級は残す）
  const k = s.case;
  for (const f of ['caseNo', 'plaintiff', 'defendant', 'place', 'evidence', 'scene', 'manner', 'job', 'injury', 'sequelaeClaim', 'other']) k[f] = '';
  k.vehicles.forEach((v) => { v.regNo = ''; v.driver = v.driver && /^(原告|被告)$/.test(v.driver) ? v.driver : ''; v.owner = v.owner && /^(原告|被告)$/.test(v.owner) ? v.owner : ''; });
  k.liability.forEach((l) => { l.detail = ''; l.evidence = ''; l.subject = /^被告/.test(l.subject) ? '被告' : ''; });
  k.sequelae.forEach((q) => { q.part = ''; });
  // 医療機関は「医療機関1」のような記号に置き換える（治療費・交通費の行との対応は保つ）
  const names = new Map();
  const alias = (x) => { if (!x) return ''; if (!names.has(x)) names.set(x, `医療機関${names.size + 1}`); return names.get(x); };
  k.treatments.forEach((t) => { t.name = alias(t.name); });
  s.detail.bills.forEach((b) => { b.hospital = alias(b.hospital); b.evidence = ''; b.note = ''; });
  s.detail.transport.forEach((t) => { t.hospital = alias(t.hospital); t.evidence = ''; t.note = ''; });
  const clr = (x) => { if (x) { x.reason = ''; x.evidence = ''; } };
  ['brace', 'hospMisc', 'hospCare', 'kyugyo', 'ippitsu'].forEach((f) => clr(s.detail[f]));
  ['tsukisoi', 'medicalOther', 'carePast', 'careFuture', 'care', 'otherActive', 'otherPassive', 'solatium'].forEach((f) => s.detail[f].forEach(clr));
  const pr = s.property;
  if (pr) {
    ['repair', 'totalLoss', 'tow', 'rental', 'hyoka', 'kyusha'].forEach((f) => clr(pr[f]));
    pr.extra.forEach((x) => { clr(x); x.label = ''; });
    pr.paid.forEach((x) => { x.note = ''; });
    pr.insurance.evidence = '';
  }
  (s.propertyDamages || []).forEach((x) => { x.label = ''; });
  if (s.death) { s.death.decedent = ''; s.death.source = ''; s.death.heirs.forEach((h, i) => { h.name = `相続人${i + 1}`; h.ownOtherLabel = h.ownOtherLabel ? '固有の損害' : ''; }); }
  return s;
}

// 読み込んだ JSON を今の形に合わせる（知らない欄は捨てる）
export function normalize(obj) {
  const base = emptyState();
  if (!obj || typeof obj !== 'object') throw new Error('JSON の形が正しくありません。');
  const s = { ...base, version: VERSION };
  for (const k of ['meta', 'basic', 'options', 'recovery']) s[k] = { ...base[k], ...pickKnown(obj[k], base[k]) };
  // 前の版の保存データ（任意保険の初期値の欄がない）は、自賠責と同じ初期値で計算していたので、それに合わせる
  if (obj.options && typeof obj.options === 'object' && !('applicationNini' in obj.options)) s.options.applicationNini = s.options.application;
  // 版1の保存データの U8 は、判決前の初期値の案A なので、最判令和8年12月15日の案B に直す
  if (!(Number(obj.version) >= 2) && s.options.U8 === 'A') s.options.U8 = 'B';
  for (const k of ['application', 'applicationNini']) if (!['legal', 'principal_plus_interest', 'principal_waive'].includes(s.options[k])) s.options[k] = base.options[k];
  // 前の版の後遺障害（等級を文字で持つ。主張に「自賠責認定と同じ」と書いたもの）は、選択式の形に直してから読む
  const rawCase = obj.case && typeof obj.case === 'object' ? { ...obj.case } : obj.case;
  if (rawCase && Array.isArray(rawCase.sequelae)) {
    rawCase.sequelae = rawCase.sequelae.map((q) => {
      if (!q || typeof q !== 'object') return q;
      const x = { ...q };
      if (/^\s*自賠責(の)?認定と同じ\s*$/.test(x.claim || '')) { x.same = true; x.claim = ''; }
      return migrateSequela(x);
    });
  }
  s.case = deepNormalize(rawCase, base.case);
  s.detail = deepNormalize(obj.detail, base.detail);
  s.property = deepNormalize(obj.property, base.property);
  if (!TOTAL_LOSS_MODES[s.property.totalLoss.mode]) s.property.totalLoss.mode = 'auto';
  if (!['A', 'B'].includes(s.options.U13)) s.options.U13 = 'A';
  s.death = deepNormalize(obj.death, base.death);
  s.death.heirs = s.death.heirs.slice(0, HEIR_MAX).map((h, i) => ({ ...h, key: /^[\w-]{1,20}$/.test(h.key) ? h.key : `h${i + 1}` }));
  s.propertyDamages = Array.isArray(obj.propertyDamages) ? obj.propertyDamages.slice(0, 200).map((x) => { const r = deepNormalize(x, ROW_SHAPES.propertyDamages); if (!PROP_KINDS[r.kind]) r.kind = 'extra'; if (!['', 'yes', 'no'].includes(r.cover)) r.cover = ''; return r; }) : [];
  // 前の版の保存データ（物損の入れ方の欄がない）で物損の欄に入力があれば、それを使う
  if (obj.property && typeof obj.property === 'object' && !('enabled' in obj.property)) s.property.enabled = true;
  const ok = (c) => c === '' || GRADE_CODES.some(([k]) => k === c);
  for (const q of s.case.sequelae) { if (!ok(q.jibaiCode)) q.jibaiCode = ''; if (!ok(q.claimCode)) q.claimCode = ''; }
  if (s.case.sequelaeGrade !== 'auto' && !ok(s.case.sequelaeGrade)) s.case.sequelaeGrade = '';
  for (const t of s.detail.transport) if (!TRANSPORT_METHODS.includes(t.method)) t.method = TRANSPORT_METHODS[0];
  s.kyotsu = { ...base.kyotsu, ...pickKnown(obj.kyotsu, base.kyotsu) };
  s.damages = Array.isArray(obj.damages) ? obj.damages.map((d) => ({ group: GROUPS[d?.group] ? d.group : 'other', label: str(d?.label), amount: str(d?.amount) })) : base.damages;
  s.payments = Array.isArray(obj.payments) ? obj.payments.map((p) => ({
    date: str(p?.date), type: BENEFITS[p?.type] ? p.type : 'non_deductible', amount: str(p?.amount),
    application: ['', 'legal', 'principal_plus_interest', 'principal_waive'].includes(p?.application) ? p.application : '', note: str(p?.note),
    niniKind: p?.niniKind === 'treatment' ? 'treatment' : 'other',
    heir: typeof p?.heir === 'string' && /^[\w-]{0,20}$/.test(p.heir) ? p.heir : '',   // 死亡事案：その相続人だけが受けた給付（遺族年金など）。'' は被相続人の分（相続分で分ける）
  })) : [];
  // 版2までの「障害・遺族の年金」は、受取人を決めたもの・備考に遺族とあるもの・死亡事案のものを遺族年金に分ける（版3から別の種類）
  if (!(Number(obj.version) >= 3)) {
    const death = deathActive(s);
    for (const p of s.payments) if (p.type === 'pension' && (p.heir || death || /遺族/.test(p.note))) p.type = 'pension_izoku';
  }
  if (!s.death.heirs.length) for (const p of s.payments) p.heir = '';
  return s;
}
// 既定の形（base）に合わせて、知らない欄を捨て、型をそろえる。配列は要素の形を base の最初の要素か既定の要素に合わせる
export const ROW_SHAPES = {
  vehicles: { side: '', type: '', regNo: '', driver: '', owner: '' },
  liability: { subject: '', basis: '', detail: '', evidence: '' },
  treatments: { name: '', kind: '', start: '', end: '' },
  sequelae: { part: '', jibaiCode: '', jibaiNo: '', same: false, claimCode: '', claimNo: '' },   // 等級は GRADE_CODES の符号と号。same：主張する等級が自賠責の認定と同じ
  bills: { hospital: '', ym: '', inDays: '', outDays: '', amount: '', evidence: '', note: '' },
  transport: { hospital: '', method: '公共交通機関', oneWay: '', km: '', perKm: '', days: '', evidence: '', note: '' },   // method：公共交通機関（片道の運賃）／自家用車（片道の距離 × 1km あたりの額）
  tsukisoi: { label: '', price: '', count: '', reason: '', evidence: '' },   // 通院付添費：日額 × 付添日数（空なら通院日数）
  carePast: { label: '', unit: '日額', price: '', count: '', start: '', end: '', amount: '', reason: '', evidence: '' },   // 既払介護費：日額×日数／月額×月数／実費（amount）
  careFuture: { label: '', unit: '日額', price: '', endMode: 'life', endAge: '', benefit: '', selfPay: false, reason: '', evidence: '' },   // 将来介護費：1行が1つの期間。benefit は介護保険の給付見込み（月額。U12 案B）
  medicalOther: { label: '', amount: '', reason: '', evidence: '' },
  care: { label: '', amount: '', reason: '', evidence: '' },
  otherActive: { label: '', amount: '', reason: '', evidence: '' },
  otherPassive: { label: '', amount: '', reason: '', evidence: '' },
  solatium: { kind: '', amount: '', reason: '', evidence: '' },
  propertyDamages: { kind: 'repair', label: '', amount: '', cover: '' },
  heirs: HEIR_SHAPE,
  extra: { label: '', amount: '', reason: '', evidence: '', cover: '' },   // 物損のその他の損害。cover：車両保険の対象か（''＝U13 の案による、'yes'／'no'）
  paid: { label: '', amount: '', date: '', note: '' },   // 物損の既払金（相手方の対物賠償保険金など。全額を控除）
  periods: null,
};
function deepNormalize(o, base) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return JSON.parse(JSON.stringify(base));
  const r = {};
  for (const [k, b] of Object.entries(base)) {
    const v = o[k];
    if (Array.isArray(b)) {
      const shape = ROW_SHAPES[k] || b[0];
      if (!Array.isArray(v)) { r[k] = JSON.parse(JSON.stringify(b)); continue; }
      r[k] = k === 'periods' ? b.map((def, i) => deepNormalize(v[i], def)) : v.slice(0, 200).map((x) => deepNormalize(x, shape));
    } else if (b && typeof b === 'object') r[k] = deepNormalize(v, b);
    else if (typeof b === 'boolean') r[k] = !!v;
    else r[k] = v === undefined || v === null ? b : String(v);
  }
  return r;
}

function pickKnown(o, base) {
  if (!o || typeof o !== 'object') return {};
  const r = {};
  for (const k of Object.keys(base)) if (k in o) r[k] = typeof base[k] === 'boolean' ? !!o[k] : str(o[k]);
  return r;
}
function str(v) { return v === null || v === undefined ? '' : String(v); }

// 設例（examples.mjs）を画面の state にする
export function stateFromExample(ex) {
  const s = emptyState();
  const e = ex.state;
  Object.assign(s.basic, e.basic || {});
  // 設例・判例の再現は、自賠責を判例どおりの法定充当で計算する（設例で別に指定したときはそれによる）
  s.options.application = 'legal';
  Object.assign(s.options, e.options || {});
  Object.assign(s.recovery, e.recovery || {});
  s.meta.title = ex.title;
  s.damages = JSON.parse(JSON.stringify(e.damages));
  s.payments = JSON.parse(JSON.stringify(e.payments));
  if (e.propertyDamages) s.propertyDamages = JSON.parse(JSON.stringify(e.propertyDamages));
  if (e.death) s.death = { ...s.death, ...JSON.parse(JSON.stringify(e.death)) };
  if (e.case) s.case = { ...s.case, ...JSON.parse(JSON.stringify(e.case)) };
  s.case.sequelae = (s.case.sequelae || []).map(migrateSequela);
  if (e.detail) s.detail = { ...s.detail, ...JSON.parse(JSON.stringify(e.detail)) };
  // 物損の入力（項目ごとに、空の入力に重ねる）
  const ep = ex.property || e.property;
  if (ep) s.property.enabled = true;
  if (ep) for (const [k, v] of Object.entries(JSON.parse(JSON.stringify(ep)))) s.property[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...s.property[k], ...v } : v;
  // 架空の設例には、共通書式に沿った入力を付けてある（費目ごとの合計は「費目ごとの金額」と同じ）
  const extra = EXAMPLE_DETAILS[ex.detailFrom || ex.id];
  if (extra) {
    s.case = { ...s.case, ...JSON.parse(JSON.stringify(extra.case || {})) };
    s.case.sequelae = (s.case.sequelae || []).map(migrateSequela);
    s.detail = { ...s.detail, ...JSON.parse(JSON.stringify(extra.detail || {})), enabled: true };
  }
  return normalize(s);
}

// 物損の請求額（主文の形）。物損は遅延損害金・充当を計算しないので、事故日からの遅延損害金を付ける
export function propertyShubunText(amountYen, input) {
  if (!(amountYen > 0)) return '';
  return `${yen(amountYen)}及びこれに対する${wareki(input.accidentDate)}から支払済みまで年${pct(input.rate).replace('%', '')}パーセントの割合による金員`;
}

// 主文の形の記載
//   遅延損害金が付く額が請求額と同じで起算日が 1 つなら「X円及び同額に対する…」
//   遅延損害金が付く額が請求額と異なるとき、内金ごとに起算日が異なるときは「X円及びうちY円に対する…」
export function shubunText(view) {
  const { r, input, opt } = view;
  const unpaid = r.unpaidInterest ?? r.interestArrears;
  const excludesStart = (from) => from !== input.accidentDate && !['days_incl', 'years_plus_days_incl'].includes(opt.dayCount);
  const segFrom = r.interestStart;
  const start = segFrom === input.accidentDate ? segFrom : (excludesStart(segFrom) ? nextDay(segFrom) : segFrom);
  // 基準日を入れたときは、基準日までの遅延損害金を加え、翌日以後の遅延損害金を付ける
  const lump = r.principal + r.attorney + (input.endDate ? unpaid : r.interestArrears) + r.fixedInterest;
  const parts = [];
  if (input.endDate) {
    // 基準日までの遅延損害金は元本の分だけ。弁護士費用は事故日から（最判昭和58年9月6日）
    if (r.principal) parts.push({ amount: r.principal, from: nextDay(input.endDate) });
    if (r.attorney) parts.push({ amount: r.attorney, from: input.accidentDate });
  } else if (start === input.accidentDate) {
    if (r.principal + r.attorney) parts.push({ amount: r.principal + r.attorney, from: input.accidentDate });
  } else {
    if (r.principal) parts.push({ amount: r.principal, from: start });
    if (r.attorney) parts.push({ amount: r.attorney, from: input.accidentDate });
  }
  const rateText = `年${pct(input.rate).replace('%', '')}パーセント`;
  let text;
  if (lump <= 0) text = '請求できる額はありません。';
  else if (!parts.length) text = yen(lump);
  else if (parts.length === 1 && parts[0].amount === lump) text = `${yen(lump)}及び同額に対する${wareki(parts[0].from)}から支払済みまで${rateText}の割合による金員`;
  else text = `${yen(lump)}及び${parts.map((x) => `うち${yen(x.amount)}に対する${wareki(x.from)}`).join('から、')}から${parts.length > 1 ? '各' : ''}支払済みまで${rateText}の割合による金員`;
  const note = [
    input.endDate ? `元本に対する${wareki(input.endDate)}までの遅延損害金 ${yen(unpaid)} を含む。` : '',
    r.interestArrears && !input.endDate ? `充当しきれなかった遅延損害金 ${yen(r.interestArrears)} を含む。` : '',
    r.fixedInterest ? `元本充当額の確定遅延損害金 ${yen(r.fixedInterest)} を含む。` : '',
  ].join('');
  return { text, note };
}
