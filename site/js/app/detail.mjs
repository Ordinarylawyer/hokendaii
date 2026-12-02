// 事案の概要・治療費等・損害項目（共通書式に沿った詳しい入力）と、その計算。
// 計算は共通書式（裁判所公表。令和8年5月14日版）の自動計算と同じ式にそろえる。DOM を使わないのでテストからも読める。

export const MAX = { vehicles: 6, liability: 4, treatments: 24, sequelae: 6, bills: 96, transport: 10, medicalOther: 9, care: 8, otherActive: 5, otherPassive: 4, solatium: 4 };
export const SOLATIUM_KINDS = ['通院慰謝料', '入院慰謝料', '入通院慰謝料', '傷害慰謝料', '後遺障害慰謝料', '死亡慰謝料'];
export const VEHICLE_TYPES = ['普通乗用自動車', '普通貨物自動車', '大型乗用自動車', '大型貨物自動車', '普通自動二輪車', '小型自動二輪車', '原動機付自転車', '自転車', '電動アシスト付き自転車', '歩行者'];
export const TRANSPORT_METHODS = ['公共交通機関', '自家用車'];
export const LIABILITY_BASES = ['民法７０９条', '民法７１５条', '自賠法３条', 'その他'];

export function emptyCase() {
  return {
    caseNo: '', plaintiff: '', defendant: '', author: '原告(ら)代理人',
    time: '', place: '', evidence: '', scene: '', manner: '',
    vehicles: [{ side: '原告側', type: '', regNo: '', driver: '原告', owner: '原告' }, { side: '被告側', type: '', regNo: '', driver: '被告', owner: '被告' }],
    liability: [{ subject: '被告', basis: '民法７０９条', detail: '', evidence: '' }],
    birth: '', job: '', injury: '',
    treatments: [],
    fixedLabel: '症状固定日', fixedDate: '',
    sequelae: [], sequelaeClaim: '', other: '',
  };
}

export function emptyDetail() {
  return {
    enabled: false,
    bills: [], transport: [],
    brace: { amount: '', reason: '', evidence: '' },
    hospMisc: { daily: '', days: '', reason: '', evidence: '' },
    hospCare: { daily: '', days: '', reason: '', evidence: '' },
    medicalOther: [], care: [], otherActive: [],
    kyugyo: { periods: [{ end: '', daily: '', mode: '休業期間', days: '', rate: '100' }, { end: '', daily: '', mode: '休業期間', days: '', rate: '' }, { end: '', daily: '', mode: '休業期間', days: '', rate: '' }], reason: '', evidence: '' },
    ippitsu: { periods: [{ income: '', lossRate: '', livingRate: '', endAge: '' }, { income: '', lossRate: '', livingRate: '', endAge: '' }, { income: '', lossRate: '', livingRate: '', endAge: '' }], reason: '', evidence: '' },
    otherPassive: [],
    solatium: [{ kind: '通院慰謝料', amount: '', reason: '', evidence: '' }, { kind: '後遺障害慰謝料', amount: '', reason: '', evidence: '' }],
  };
}

const n = (v) => { const s = String(v ?? '').replace(/[,，\s円]/g, '').replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)); const x = Number(s); return s !== '' && Number.isFinite(x) ? x : 0; };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const days = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const addDays = (iso, k) => { const t = new Date(`${iso}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };

// 満年齢（共通書式は DATEDIF(生年月日, 基準日 + 1, "Y")）
export function ageAt(birth, date) {
  if (!isDate(birth) || !isDate(date)) return null;
  const d = addDays(date, 1);
  const [by, bm, bd] = birth.split('-').map(Number);
  const [y, m, dd] = d.split('-').map(Number);
  return y - by - ((m < bm || (m === bm && dd < bd)) ? 1 : 0);
}

// ライプニッツ係数（共通書式と同じ：始期年齢から終期年齢までの係数を、症状固定時からの係数の差で出し、小数第4位に丸める）
export function leibniz(rate, fixedAge, startAge, endAge) {
  if (!(rate > 0) || endAge <= startAge) return 0;
  const f = (age) => (1 - (1 + rate) ** (fixedAge - age)) / rate;
  return Math.round((f(endAge) - f(startAge)) * 10000) / 10000;
}

// 治療費等集計表：医療機関ごとの入院・通院日数
export function visitDays(detail) {
  const map = new Map();
  for (const b of detail.bills) {
    const k = b.hospital || '';
    const e = map.get(k) || { inDays: 0, outDays: 0 };
    e.inDays += n(b.inDays); e.outDays += n(b.outDays); map.set(k, e);
  }
  return map;
}

// 詳しい入力から、各損害項目の額を計算する
//   base: { accidentDate, rate }、kase: 事案の概要
export function computeDetail(detail, kase, base) {
  const vd = visitDays(detail);
  const bills = detail.bills.reduce((s, b) => s + n(b.amount), 0);
  const transportRows = detail.transport.map((t) => {
    const d = t.days !== '' && t.days !== undefined ? n(t.days) : (vd.get(t.hospital || '')?.outDays || 0);
    // 片道の額：公共交通機関は運賃、自家用車は 片道の距離（km） × 1km あたりの額（ガソリン代等）
    const car = t.method === '自家用車';
    const oneWayCost = car ? n(t.km) * n(t.perKm) : n(t.oneWay);
    return { ...t, car, oneWayCost, daysUsed: d, amount: Math.floor(oneWayCost * 2 * d) };
  });
  const transport = transportRows.reduce((s, t) => s + t.amount, 0);
  const inDaysTotal = [...vd.values()].reduce((s, e) => s + e.inDays, 0);
  const daily = (x) => { const d = x.days !== '' ? n(x.days) : inDaysTotal; return { days: d, amount: Math.floor(n(x.daily) * d) }; };
  const hospMisc = daily(detail.hospMisc), hospCare = daily(detail.hospCare);

  // 休業損害（期間1 の始期は事故日、期間2・3 の始期は前の期間の終期の翌日）
  const kPeriods = [];
  let start = base.accidentDate;
  for (const p of detail.kyugyo.periods) {
    const s = start;
    const d = p.mode === '休業日数' ? n(p.days) : (isDate(s) && isDate(p.end) ? days(s, p.end) + 1 : 0);
    const amount = Math.floor(n(p.daily) * d * n(p.rate) / 100);
    kPeriods.push({ start: s, end: p.end, days: d, amount });
    start = isDate(p.end) ? addDays(p.end, 1) : '';
  }
  const kyugyo = kPeriods.reduce((s, p) => s + p.amount, 0);

  // 逸失利益（始期は症状固定時・死亡時の年齢。期間2・3 の始期は前の期間の終期）
  const fixedAge = ageAt(kase.birth, kase.fixedDate);
  const iPeriods = [];
  let startAge = fixedAge;
  for (const p of detail.ippitsu.periods) {
    const endAge = p.endAge !== '' ? n(p.endAge) : startAge;
    const coef = fixedAge === null ? 0 : leibniz(base.rate, fixedAge, startAge, endAge);
    const amount = Math.floor(n(p.income) * n(p.lossRate) / 100 * (1 - n(p.livingRate) / 100) * coef);
    iPeriods.push({ startAge, endAge, years: endAge - startAge, coef, amount });
    startAge = endAge;
  }
  const ippitsu = iPeriods.reduce((s, p) => s + p.amount, 0);

  const sum = (rows) => rows.reduce((s, r) => s + n(r.amount), 0);
  const items = {
    bills, brace: n(detail.brace.amount), hospMisc: hospMisc.amount, hospCare: hospCare.amount, transport,
    medicalOther: sum(detail.medicalOther), care: sum(detail.care), otherActive: sum(detail.otherActive),
    kyugyo, ippitsu, otherPassive: sum(detail.otherPassive), solatium: sum(detail.solatium),
  };
  return { items, transportRows, hospMisc, hospCare, inDaysTotal, kPeriods, iPeriods, fixedAge, total: Object.values(items).reduce((s, v) => s + v, 0) };
}

// 計算エンジンの費目グループに振り分ける
//   療養費（治療費・装具代・入院雑費・付添費・通院交通費・その他の療養費）は、共通書式と同じく労災の療養給付で填補される項目
export function toDamages(detail, kase, base) {
  const c = computeDetail(detail, kase, base);
  const out = [];
  const add = (group, label, amount) => { if (amount > 0) out.push({ group, label, amount: String(amount) }); };
  add('medical', '治療費・文書料', c.items.bills);
  add('medical_other', '装具代', c.items.brace);
  add('medical_other', '入院雑費', c.items.hospMisc);
  add('medical_other', '入院付添費', c.items.hospCare);
  add('medical_other', '通院交通費', c.items.transport);
  for (const r of detail.medicalOther) add('medical_other', r.label || 'その他の療養費', n(r.amount));
  for (const r of detail.care) add('care', r.label || '介護費', n(r.amount));
  for (const r of detail.otherActive) add(/葬儀|葬祭/.test(r.label || '') ? 'funeral' : 'other', r.label || 'その他積極損害', n(r.amount));
  add('kyugyo', '休業損害', c.items.kyugyo);
  add('ippitsu', '逸失利益', c.items.ippitsu);
  for (const r of detail.otherPassive) add('negative', r.label || 'その他消極損害', n(r.amount));
  for (const r of detail.solatium) add('solatium', r.kind || '慰謝料', n(r.amount));
  return out;
}

// 共通書式に沿った入力を使うとき、費目（GROUPS）ごとに、詳しい入力があればそれを使い、
// 詳しい入力がない費目は「費目ごとの金額」の入力を使う。
// 返り値：{ detail: 詳しい入力から出した損害, simple: 費目ごとの金額のうち使うもの, unused: 詳しい入力があるので使わないもの }
export function mergeDamages(detail, damages, kase, base) {
  const fromDetail = toDamages(detail, kase, base);
  const covered = new Set(fromDetail.map((x) => x.group));
  const rows = (damages || []).filter((x) => n(x.amount));
  return { detail: fromDetail, simple: rows.filter((x) => !covered.has(x.group)), unused: rows.filter((x) => covered.has(x.group)), covered };
}
