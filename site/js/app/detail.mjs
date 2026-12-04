// 事案の概要・治療費等・損害項目（共通書式に沿った詳しい入力）と、その計算。
// 計算は共通書式（裁判所公表。令和8年5月14日版）の自動計算と同じ式にそろえる。DOM を使わないのでテストからも読める。
import { DATA } from '../data.mjs';

export const MAX = { vehicles: 6, liability: 4, treatments: 24, sequelae: 6, bills: 96, transport: 10, medicalOther: 9, care: 8, otherActive: 5, otherPassive: 4, solatium: 4 };
// 共通書式の同じ欄を分け合う入力（通院付添費はその他の療養費の欄、既払介護費・将来介護費は介護費の欄）
export const SHARED = { tsukisoi: 'medicalOther', carePast: 'care', careFuture: 'care' };
export const SOLATIUM_KINDS = ['通院慰謝料', '入院慰謝料', '入通院慰謝料', '傷害慰謝料', '後遺障害慰謝料', '死亡慰謝料'];
export const VEHICLE_TYPES = ['普通乗用自動車', '普通貨物自動車', '大型乗用自動車', '大型貨物自動車', '普通自動二輪車', '小型自動二輪車', '原動機付自転車', '自転車', '電動アシスト付き自転車', '歩行者'];
export const TRANSPORT_METHODS = ['公共交通機関', '自家用車'];
// よく使うその他積極損害（通院付添費・既払介護費・将来介護費）の単価の単位
export const CARE_PAST_UNITS = ['日額', '月額', '実費'];
export const CARE_FUTURE_UNITS = ['日額', '月額', '年額'];
export const LIFE_BASES = { fixed: '症状固定日', accident: '事故日', manual: '手入力' };
export const LIFE_TABLE_PICKS = { published: 'その日に公表済みの最新の表', year: 'その年の表' };
export const LIFE_ROUNDINGS = { floor: '年未満を切り捨て', round: '年未満を四捨五入' };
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
    sequelae: [], sequelaeGrade: '', sequelaeClaim: '', other: '',
  };
}

export function emptyDetail() {
  return {
    enabled: false,
    bills: [], transport: [],
    brace: { amount: '', reason: '', evidence: '' },
    hospMisc: { daily: '', days: '', reason: '', evidence: '' },
    hospCare: { daily: '', days: '', reason: '', evidence: '' },
    tsukisoi: [], medicalOther: [], carePast: [], careFuture: [], care: [], otherActive: [],
    life: { sex: '', basis: 'fixed', pick: 'published', rounding: 'floor', years: '' },
    akai: { table: 'I', inDays: '', outDays: '', visits: '', long: false, up: '', grade: '', death: '', deathAmount: '' },
    wage: { basis: 'accident', year: '', pick: 'year', sex: 'male', edu: 'all', age: 'all', rate: '100' },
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

// 平均余命（簡易生命表）。基準日（症状固定日・事故日）の年齢の平均余命を、選んだ表から引く
//   pick: published … 基準日に公表済みの最新の表／year … 基準日の年の表（まだない年は、持っている最新の表）
export function lifeTableFor(date, pick = 'published') {
  if (!isDate(date)) return null;
  const ts = DATA.lifeTables.tables;
  if (pick === 'year') {
    const y = Number(date.slice(0, 4));
    return ts.find((t) => t.year === y) || [...ts].reverse().find((t) => t.year < y) || null;
  }
  return [...ts].reverse().find((t) => t.published <= date) || null;
}
export function lifeExpectancy(life, kase, base) {
  const l = life || {};
  const fixedAge = ageAt(kase.birth, kase.fixedDate);
  if (l.basis === 'manual') {
    if (l.years === '' || fixedAge === null) return { ok: false, msg: l.years === '' ? '平均余命の年数を入れてください。' : '生年月日と症状固定日を入れてください。' };
    const years = n(l.years);
    return { ok: true, manual: true, age: fixedAge, years, endAge: fixedAge + years, text: `平均余命${years}年（症状固定時${fixedAge}歳）` };
  }
  const date = l.basis === 'accident' ? base.accidentDate : kase.fixedDate;
  const basisLabel = LIFE_BASES[l.basis === 'accident' ? 'accident' : 'fixed'];
  const age = ageAt(kase.birth, date);
  if (age === null) return { ok: false, msg: `生年月日と${basisLabel}を入れてください。` };
  if (l.sex !== '男' && l.sex !== '女') return { ok: false, msg: '平均余命を引くため、性別を選んでください。' };
  const t = lifeTableFor(date, l.pick);
  if (!t) return { ok: false, msg: `${basisLabel}に公表済みの簡易生命表がありません（持っている表は${DATA.lifeTables.tables[0].label}から）。手入力にしてください。` };
  const ex = t[l.sex === '男' ? 'male' : 'female'][Math.min(age, 105)];
  const years = l.rounding === 'round' ? Math.round(ex) : Math.floor(ex);
  const sameYear = l.pick === 'year' && t.year !== Number(date.slice(0, 4));
  return {
    ok: true, table: t, age, ex, years, endAge: age + years, basisLabel,
    text: `${t.label}（${age}歳・${l.sex}）平均余命${ex.toFixed(2)}年 → ${years}年（${LIFE_ROUNDINGS[l.rounding === 'round' ? 'round' : 'floor']}。${basisLabel}${age}歳から${age + years}歳まで）`,
    note: sameYear ? `${date.slice(0, 4)}年の表はまだないため、${t.label}を使いました。` : '',
  };
}

// ---------- 赤い本（民事交通事故訴訟 損害賠償額算定基準 令和8年版 上巻）の基準 ----------
export const AKAI = DATA.akaiHon;
export const akaiSrc = (page) => `赤い本令和8年版上巻${page}頁`;
// 別表I・II の値（万円）。i：入院の月数、j：通院の月数（いずれも整数）。
//   表に記載のない範囲（15月を超える月・入院と通院の合計が20月を超える欄）は、表の見方4により、
//   1月につき「15月の基準額 − 14月の基準額」（入院は入院のみの欄、通院は通院のみの欄の差）を加える。
//   入院・通院とも15月以内で記載のない欄（入院と通院の合計が20月を超える欄）は、入院が1月少ない欄に入院の差を加えた額と、
//   通院が1月少ない欄に通院の差を加えた額の、大きい方とする（このアプリの扱い。記載のある欄から順に求める）。
export function akaiCell(tableId, i, j) {
  const t = AKAI.tables[tableId];
  const A = t.inpatientOnly, R = t.byOutpatient;
  const dA = A[14] - A[13], dB = R[14][0] - R[13][0];
  if (i <= 0 && j <= 0) return 0;
  if (j <= 0) return i <= 15 ? A[i - 1] : A[14] + (i - 15) * dA;
  if (j > 15) return akaiCell(tableId, i, 15) + (j - 15) * dB;
  if (i > 15) return akaiCell(tableId, 15, j) + (i - 15) * dA;
  const row = R[j - 1];
  const maxI = row.length - 1;
  if (i <= maxI) return row[i];
  return Math.max(akaiCell(tableId, i - 1, j) + dA, akaiCell(tableId, i, j - 1) + dB);
}
// 入通院慰謝料：入院日数・通院期間（日）を30日＝1月として月数にし、月に満たない日数は前後の月の額の差を日割りする（両方向の比例配分）。
//   通院が長期にわたるときは、実通院日数の3.5倍（別表II は3倍）を通院期間の目安にできる（短い方を使う）。増額（%）を掛ける。
export function akaiInjury(a) {
  const tableId = a.table === 'II' ? 'II' : 'I';
  const inDays = n(a.inDays), outRaw = n(a.outDays);
  const factor = AKAI.standards.injury.longVisitFactor[tableId];
  const capped = a.long && a.visits !== '' ? Math.min(outRaw, Math.round(n(a.visits) * factor)) : outRaw;
  if (!inDays && !capped) return { ok: false, msg: '入院日数か通院期間（日）を入れてください。' };
  const x = inDays / 30, y = capped / 30;
  const i0 = Math.floor(x), j0 = Math.floor(y), fx = x - i0, fy = y - j0;
  const v = (i, j) => akaiCell(tableId, i, j);
  const man = v(i0, j0) * (1 - fx) * (1 - fy) + v(i0 + 1, j0) * fx * (1 - fy) + v(i0, j0 + 1) * (1 - fx) * fy + v(i0 + 1, j0 + 1) * fx * fy;
  const base = Math.floor(man * 10000);
  const up = a.up === '' || a.up === undefined ? 0 : n(a.up);
  const amount = Math.floor(base * (100 + up) / 100);
  const md = (d) => (d < 30 ? `${d}日` : `${Math.floor(d / 30)}月${d % 30 ? `${d % 30}日` : ''}`);
  const out = a.long && capped < outRaw ? `通院${md(capped)}（実通院${n(a.visits)}日×${factor}）` : `通院${md(capped)}`;
  const text = `${akaiSrc(AKAI.tables[tableId].page)}の別表${tableId}${inDays ? `、入院${md(inDays)}` : ''}${capped ? `、${out}` : ''}（月に満たない日数は日割り）で${yenStr(base)}${up ? `、${up}%増額して${yenStr(amount)}` : ''}`;
  return { ok: true, tableId, inDays, outDays: capped, base, amount, text };
}
export function akaiSequela(grade) {
  const g = Number(grade);
  if (!(g >= 1 && g <= 14)) return null;
  const s = AKAI.standards.sequela;
  return { amount: s.byGrade[g - 1], text: `${g}級。${akaiSrc(s.page)}の基準 ${yenStr(s.byGrade[g - 1])}` };
}
// 労働能力喪失率表（労働省労働基準局長通牒 昭和32年7月2日基発第551号）
export const LOSS_RATES = DATA.lossRates;
export function lossRateOf(grade) {
  const g = Number(grade);
  return g >= 1 && g <= 14 ? LOSS_RATES.byGrade[g - 1] : null;
}
// ---------- 後遺障害の等級（選択式）と併合 ----------
// 等級の符号：'I-1'・'I-2'（別表第一）、'II-1'〜'II-14'（別表第二）、'none'（非該当）、''（未入力）
export const GRADE_CODES = [['', '—'], ['none', '非該当'], ['I-1', '別表第一 1級'], ['I-2', '別表第一 2級'], ...Array.from({ length: 14 }, (_, i) => [`II-${i + 1}`, `${i + 1}級`])];
export const gradeNum = (code) => { const m = /^(I|II)-(\d+)$/.exec(code || ''); return m ? Number(m[2]) : null; };
export const gradeLabel = (code) => (GRADE_CODES.find(([k]) => k === code) || ['', ''])[1];
// 共通書式に書く文字（「14級9号」「別表第一 2級1号」「非該当」）
export function gradeText(code, no) {
  if (!code) return '';
  if (code === 'none') return '非該当';
  const g = gradeNum(code);
  return `${code.startsWith('I-') ? '別表第一 ' : ''}${g}級${no ? `${no}号` : ''}`;
}
// 文字から等級を読む（前の版の保存データ・共通書式の読み込み）。読めなければ null
export function parseGrade(text) {
  const t = String(text || '').normalize('NFKC').replace(/\s+/g, '');
  if (!t) return { code: '', no: '' };
  if (/^(非該当|なし|無)$/.test(t)) return { code: 'none', no: '' };
  const m = /^(?:別表第?([一二12]))?(?:併合)?第?(\d{1,2})級(?:(\d+)号)?/.exec(t.replace(/^併合/, ''));
  if (!m) return null;
  const table = m[1] === '一' || m[1] === '1' ? 'I' : 'II';
  const g = Number(m[2]);
  if (table === 'I' ? g > 2 : g > 14) return null;
  return { code: `${table}-${g}`, no: m[3] || '' };
}
// 前の版の形（jibai・claim を文字で持つ）から、選択式の形にする
export function migrateSequela(q) {
  if (!q || typeof q !== 'object') return q;
  if ('jibaiCode' in q && 'claimCode' in q) return q;
  const j = parseGrade(q.jibai), c = parseGrade(q.claim);
  const r = { part: q.part || '', jibaiCode: j ? j.code : '', jibaiNo: j ? j.no : '', same: !!q.same, claimCode: c ? c.code : '', claimNo: c ? c.no : '' };
  const lost = [!j && q.jibai ? `自賠責：${q.jibai}` : '', !c && q.claim ? `主張：${q.claim}` : ''].filter(Boolean);
  if (lost.length) r.part = [r.part, `（${lost.join('、')}）`].join('');
  return r;
}
export const sequelaCode = (q) => (q.same ? q.jibaiCode : (q.claimCode || ''));
// 併合（自動車損害賠償保障法施行令2条1項3号ロ〜ホ）：別表第二の後遺障害が二以上あるとき、
//   5級以上が二以上 → 重い方の3級上位、8級以上が二以上 → 2級上位、13級以上が二以上 → 1級上位、それ以外 → 重い方の等級（1級が上限）。
//   別表第一（介護を要する後遺障害）があるときは、その等級による（別表第二との組合せは扱わない）。
//   同号ニの保険金額の調整（合算額が上限）は等級ではなく金額の話なので、ここでは扱わない。
export function mergeGrades(codes) {
  const cs = codes.filter((c) => c && c !== 'none');
  if (!cs.length) return null;
  const t1 = cs.filter((c) => c.startsWith('I-')).map(gradeNum).sort((a, b) => a - b);
  if (t1.length) return { code: `I-${t1[0]}`, merged: false, text: `別表第一 ${t1[0]}級` };
  const gs = cs.map(gradeNum).sort((a, b) => a - b);
  if (gs.length === 1) return { code: `II-${gs[0]}`, merged: false, text: `${gs[0]}級` };
  const [g1, g2] = gs;
  const up = g2 <= 5 ? 3 : g2 <= 8 ? 2 : g2 <= 13 ? 1 : 0;
  const item = g2 <= 5 ? 'ロ' : g2 <= 8 ? 'ハ' : g2 <= 13 ? 'ニ' : 'ホ';
  const g = Math.max(1, g1 - up);
  const why = up ? `${g2 <= 5 ? '5級' : g2 <= 8 ? '8級' : '13級'}以上が二以上あるので、重い方（${g1}級）の${up}級上位` : '重い方の等級';
  return { code: `II-${g}`, merged: true, text: `併合${g}級（${gs.map((x) => `${x}級`).join('・')}。自賠法施行令2条1項3号${item}：${why}）` };
}
// 採用する等級：選んでいればそれ、なければ併合の結果
export function adoptedGrade(kase) {
  const auto = mergeGrades((kase.sequelae || []).map(sequelaCode));
  const chosen = kase.sequelaeGrade || '';
  if (chosen && chosen !== 'auto') return { code: chosen, auto, chosen: true };
  return { code: auto ? auto.code : '', auto, chosen: false };
}
// 労働能力喪失率・後遺障害慰謝料の等級の初期値（数字）
export function gradeFromSequelae(kase) {
  return gradeNum(adoptedGrade({ ...kase, sequelae: (kase.sequelae || []).map(migrateSequela) }).code);
}

// 逸失利益の終期の目安（111頁）：原則67歳。症状固定時の年齢が67歳を超えるとき、
//   または症状固定時から67歳までの年数が平均余命（簡易生命表）の2分の1より短いときは、平均余命の2分の1
export function akaiLossEnd(life, kase, base) {
  const s = AKAI.standards.lossEnd;
  const fixedAge = ageAt(kase.birth, kase.fixedDate);
  if (fixedAge === null) return { ok: false, msg: '生年月日と症状固定日を入れてください。' };
  const l = lifeExpectancy({ ...life, basis: life?.basis === 'manual' ? 'manual' : 'fixed' }, kase, base);
  if (!l.ok) {
    if (fixedAge >= s.age) return { ok: false, msg: `症状固定時${fixedAge}歳で67歳以上なので、平均余命の2分の1を使います。${l.msg}` };
    return { ok: true, endAge: s.age, text: `終期${s.age}歳（${akaiSrc(s.page)}。67歳までの年数と平均余命の2分の1を比べるには、将来介護費の欄の平均余命の設定（性別など）を入れてください）` };
  }
  const half = l.manual ? l.years / 2 : l.ex / 2;
  const years = Math.max(1, life?.rounding === 'round' ? Math.round(half) : Math.floor(half));
  const halfText = `平均余命${l.manual ? `${l.years}年` : `${l.ex.toFixed(2)}年（${l.table.label}）`}の2分の1（${years}年）`;
  if (fixedAge < s.age && s.age - fixedAge >= years) return { ok: true, endAge: s.age, text: `症状固定時${fixedAge}歳。67歳までの${s.age - fixedAge}年が${halfText}以上なので、終期${s.age}歳（${akaiSrc(s.page)}）` };
  const why = fixedAge >= s.age ? `67歳以上なので、${halfText}をとり` : `67歳までの${s.age - fixedAge}年が${halfText}より短いので、平均余命の2分の1をとり`;
  return { ok: true, endAge: fixedAge + years, text: `症状固定時${fixedAge}歳。${why}、終期${fixedAge + years}歳（${akaiSrc(s.page)}）` };
}

// 賃金センサス（賃金構造基本統計調査。一般労働者・産業計・企業規模計（10人以上）・民営事業所。表番号1）
export const WAGE_BASES = { accident: '事故時', fixed: '症状固定時', year: '年を指定' };
export const WAGE_PICKS = { year: 'その年の表', published: 'その日に公開済みの最新の表' };
export const WAGE_SEXES = { all: '男女計', male: '男', female: '女' };
export const WAGE_EDU_LABEL = { all: '学歴計' };
export const wageAgeLabel = (a) => (a === 'all' ? '全年齢' : a === 'auto' ? '年齢から選ぶ' : a.startsWith('-') ? `〜${a.slice(1)}歳` : a.endsWith('-') ? `${a.slice(0, -1)}歳〜` : `${a.replace('-', '〜')}歳`);
export function wageAgeClass(age) {
  if (age === null || age === undefined) return null;
  if (age < 20) return '-19';
  if (age >= 70) return '70-';
  const lo = Math.floor(age / 5) * 5;
  return `${lo}-${lo + 4}`;
}
export function wageTableFor(year, date, pick) {
  const ts = DATA.wageCensus.tables;
  if (pick === 'published') return isDate(date) ? [...ts].reverse().find((t) => t.published <= date) || null : null;
  return ts.find((t) => t.year === year) || (year > ts[ts.length - 1].year ? ts[ts.length - 1] : null);
}
// 選んだ条件の年収（きまって支給する現金給与額 × 12 ＋ 年間賞与その他特別給与額）と、割合を掛けた額・日額（÷365、円未満切り捨て）
export function wageCensus(sel, kase, base) {
  const w = sel || {};
  const basis = WAGE_BASES[w.basis] ? w.basis : 'accident';
  const date = basis === 'fixed' ? kase.fixedDate : basis === 'accident' ? base.accidentDate : '';
  const year = basis === 'year' ? n(w.year) : isDate(date) ? Number(date.slice(0, 4)) : null;
  if (!year) return { ok: false, msg: basis === 'year' ? '年を入れてください。' : `${basis === 'fixed' ? '症状固定日' : '事故日'}を入れてください。` };
  const pick = basis === 'year' ? 'year' : (WAGE_PICKS[w.pick] ? w.pick : 'year');
  const t = wageTableFor(year, date, pick);
  const ts = DATA.wageCensus.tables;
  if (!t) return { ok: false, msg: `${year}年の表がありません（持っている表は${ts[0].label}から${ts[ts.length - 1].label}まで）。` };
  const note = pick === 'year' && t.year !== year ? `${year}年の表はまだないため、${t.label}を使いました。` : '';
  const sex = WAGE_SEXES[w.sex] ? w.sex : 'all';
  let edu = w.edu || 'all';
  let eduNote = '';
  if (edu !== 'all' && !t.edus.includes(edu)) {
    // 令和元年以前は「大学・大学院」、令和2年からは「大学」「大学院」・「専門学校」がある
    if ((edu === '大学' || edu === '大学院') && t.edus.includes('大学・大学院')) { eduNote = `${t.label}は「大学・大学院」の区分です。`; edu = '大学・大学院'; }
    else return { ok: false, msg: `${t.label}には「${edu}」の区分がありません（${t.edus.join('・')}）。` };
  }
  let age = w.age || 'all';
  let personAge = null;
  if (age === 'auto') {
    personAge = basis === 'fixed' ? ageAt(kase.birth, kase.fixedDate) : ageAt(kase.birth, base.accidentDate);
    age = wageAgeClass(personAge);
    if (!age) return { ok: false, msg: '年齢から選ぶには、生年月日と事故日（症状固定日）を入れてください。' };
  }
  const v = t.data[sex]?.[edu]?.[age];
  if (!v) return { ok: false, msg: `${t.label}の${WAGE_SEXES[sex]}・${edu === 'all' ? '学歴計' : edu}・${wageAgeLabel(age)}の数値はありません。` };
  const [monthly, bonus] = v;
  const annual = Math.round((monthly * 12 + bonus) * 1000);
  const rate = w.rate === '' || w.rate === undefined ? 100 : n(w.rate);
  const rated = Math.floor(annual * rate / 100);
  const daily = Math.floor(rated / 365);
  const cond = `産業計・企業規模計・${WAGE_SEXES[sex]}・${edu === 'all' ? '学歴計' : edu}・${wageAgeLabel(age)}${personAge !== null ? `（${basis === 'fixed' ? '症状固定時' : '事故時'}${personAge}歳）` : ''}`;
  const text = `${t.label}（${cond}）年収${yenStr(annual)}（きまって支給する現金給与額${monthly}千円×12＋年間賞与その他特別給与額${bonus}千円）${rate !== 100 ? `×${rate}%＝${yenStr(rated)}` : ''}`;
  return { ok: true, table: t, sex, edu, age, monthly, bonus, annual, rate, rated, daily, text, note: [note, eduNote].filter(Boolean).join(' ') };
}

const yenStr = (v) => `${Number(v).toLocaleString('ja-JP')}円`;
// 通院付添費：日額 × 付添日数（付添日数が空なら通院日数の合計）
function tsukisoiRows(detail, outDaysTotal) {
  return detail.tsukisoi.map((x) => {
    const days = x.count !== '' && x.count !== undefined ? n(x.count) : outDaysTotal;
    const amount = Math.floor(n(x.price) * days);
    const std = AKAI.standards.tsukisoi;
    const auto = `日額${yenStr(n(x.price))}${n(x.price) === std.daily ? `（${akaiSrc(std.page)}の基準）` : ''}×${days}日${x.count !== '' && outDaysTotal ? `（通院${outDaysTotal}日のうち付添い${days}日）` : '（通院日数）'}`;
    return { ...x, label: x.label || '通院付添費', days, amount, autoReason: auto };
  });
}
// 既払介護費（症状固定後から算定日まで）：日額 × 日数（期間から数える）／月額 × 月数／実費
function carePastRows(detail) {
  return detail.carePast.map((x) => {
    const unit = CARE_PAST_UNITS.includes(x.unit) ? x.unit : '日額';
    if (unit === '実費') return { ...x, unit, label: x.label || '介護費（既払）', amount: n(x.amount), autoReason: `実費${x.start || x.end ? `（${x.start || ''}〜${x.end || ''}）` : ''}` };
    const count = x.count !== '' && x.count !== undefined ? n(x.count) : (unit === '日額' && isDate(x.start) && isDate(x.end) ? days(x.start, x.end) + 1 : 0);
    const amount = Math.floor(n(x.price) * count);
    return { ...x, unit, count, label: x.label || '介護費（既払）', amount, autoReason: `${unit}${yenStr(n(x.price))}×${count}${unit === '日額' ? '日' : 'か月'}${x.start || x.end ? `（${x.start || ''}〜${x.end || ''}）` : ''}` };
  });
}
// 将来介護費：年額（日額×365・月額×12）× ライプニッツ係数（症状固定時を基準に、始期・終期の年齢の係数の差）
//   1行が1つの期間。1行目の始期は、既払介護費の終わりの日の年齢（なければ症状固定時の年齢）。2行目からは前の行の終期
//   終期は「平均余命まで」か年齢。介護保険の給付見込み（月額）は、論点 U12 で将来分も控除するときに使う
export function careFutureRows(detail, kase, base, life) {
  const fixedAge = ageAt(kase.birth, kase.fixedDate);
  const pastEnd = detail.carePast.map((x) => x.end).filter(isDate).sort().pop();
  let startAge = pastEnd ? ageAt(kase.birth, pastEnd) : fixedAge;
  return detail.careFuture.map((x) => {
    const unit = CARE_FUTURE_UNITS.includes(x.unit) ? x.unit : '日額';
    const mult = unit === '日額' ? 365 : unit === '月額' ? 12 : 1;
    const toLife = x.endMode !== 'age';
    const endAge = toLife ? (life.ok ? life.endAge : null) : (x.endAge !== '' ? n(x.endAge) : null);
    const s = startAge;
    const ok = fixedAge !== null && s !== null && endAge !== null && endAge > s;
    const coef = ok ? leibniz(base.rate, fixedAge, s, endAge) : 0;
    const annual = n(x.price) * mult;
    const amount = Math.floor(annual * coef);
    const benefitPV = Math.min(amount, Math.floor(n(x.benefit) * 12 * coef));
    const why = !ok ? (fixedAge === null ? '生年月日と症状固定日を入れてください。' : endAge === null ? (toLife ? life.msg || '平均余命が出せません。' : '終期の年齢を入れてください。') : '終期が始期より後になるようにしてください。') : '';
    const stdC = AKAI.standards.careFuture;
    const auto = ok ? `${unit}${yenStr(n(x.price))}${unit === '日額' && n(x.price) === stdC.daily ? `（${akaiSrc(stdC.page)}の近親者付添人の基準）` : ''}${mult > 1 ? `×${mult}` : ''}×${coef.toFixed(4)}（${s}歳から${endAge}歳まで${endAge - s}年のライプニッツ係数${toLife && life.ok ? '。' + life.text : ''}）${x.selfPay ? '。介護保険の自己負担分' : ''}` : '';
    if (endAge !== null) startAge = endAge;
    return { ...x, unit, label: x.label || '将来介護費', startAge: s, endAge, years: ok ? endAge - s : 0, coef, annual, amount, benefitPV: ok ? benefitPV : 0, autoReason: auto, error: why };
  });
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
  const outDaysTotal = [...vd.values()].reduce((s, e) => s + e.outDays, 0);
  const life = lifeExpectancy(detail.life, kase, base);
  const tsukisoi = tsukisoiRows(detail, outDaysTotal);
  const carePast = carePastRows(detail);
  const careFuture = careFutureRows(detail, kase, base, life);
  const items = {
    bills, brace: n(detail.brace.amount), hospMisc: hospMisc.amount, hospCare: hospCare.amount, transport,
    medicalOther: sum(tsukisoi) + sum(detail.medicalOther), care: sum(carePast) + sum(careFuture) + sum(detail.care), otherActive: sum(detail.otherActive),
    kyugyo, ippitsu, otherPassive: sum(detail.otherPassive), solatium: sum(detail.solatium),
  };
  // 共通書式の欄ごとの行（その他の療養費・介護費は、よく使う費目の行を先に、自由に入れた行をその後に）
  const reasonOf = (x) => x.reason || x.autoReason || '';
  const lists = {
    medicalOther: [...tsukisoi.map((x) => ({ ...x, reason: reasonOf(x) })), ...detail.medicalOther],
    care: [...carePast.map((x) => ({ ...x, reason: reasonOf(x) })), ...careFuture.map((x) => ({ ...x, reason: reasonOf(x) })), ...detail.care],
    otherActive: detail.otherActive,
  };
  const careBenefitPV = careFuture.reduce((s, x) => s + x.benefitPV, 0);
  return { items, transportRows, hospMisc, hospCare, inDaysTotal, outDaysTotal, kPeriods, iPeriods, fixedAge, life, tsukisoi, carePast, careFuture, careBenefitPV, lists, total: Object.values(items).reduce((s, v) => s + v, 0) };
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
  for (const r of c.lists.medicalOther) add('medical_other', r.label || 'その他の療養費', n(r.amount));
  for (const r of c.lists.care) add('care', r.label || '介護費', n(r.amount));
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
