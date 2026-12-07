// 共通書式（交通損害賠償事件の共通書式。裁判所公表、令和8年5月14日版）への書き出し。
// 入力から「どのシートのどのセルに何を書くか」を作る。共通書式そのものは同梱しない（利用者が読み込ませる）。
import { BENEFITS, GROUPS } from '../engine/engine.mjs';
import { positionText } from './model.mjs';
import { computeDetail, mergeDamages, MAX, gradeText, adoptedGrade } from './detail.mjs';
import { dateSerial, nonBlankCells } from './xlsx.mjs';
import { propertyOf, propertyInUse, insuranceNote, PROP_ROWS, ADDBACK_LABEL } from './property.mjs';

export const SHEETS = { case: '事案の概要', damages: '損害額一覧表', bills: '治療費等集計表' };

// 書き込む列（損害額一覧表・治療費等集計表の、主張・試算ごとの列）
export const SIDES = {
  plaintiff: { label: '原告側主張等', reasonLabel: '理由等', amount: 'F', reason: 'G', evidence: 'H', end: 'G', bill: 'H', billEvidence: 'I', billNote: 'J' },
  defendant: { label: '被告側主張等', reasonLabel: '理由・証拠等', amount: 'I', reason: 'J', evidence: null, end: 'J', bill: 'K', billEvidence: null, billNote: 'L' },
  trial1: { label: '試算１', reasonLabel: '備考', amount: 'L', reason: 'M', evidence: null, end: 'M', bill: 'M', billEvidence: null, billNote: 'N' },
  trial2: { label: '試算２', reasonLabel: '備考', amount: 'N', reason: 'O', evidence: null, end: 'O', bill: 'O', billEvidence: null, billNote: 'P' },
  trial3: { label: '試算３', reasonLabel: '備考', amount: 'P', reason: 'Q', evidence: null, end: 'Q', bill: 'Q', billEvidence: null, billNote: 'R' },
  trial4: { label: '試算４', reasonLabel: '備考', amount: 'R', reason: 'S', evidence: null, end: 'S', bill: 'S', billEvidence: null, billNote: 'T' },
};

const num = (v) => { const s = String(v ?? '').replace(/[,，\s円]/g, ''); const x = Number(s); return s !== '' && Number.isFinite(x) ? x : null; };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const dv = (s) => (isDate(s) ? dateSerial(s) : null);
const yen = (n) => `${Math.round(n).toLocaleString('ja-JP')}円`;

// 労災等給付の行（損害額一覧表 165〜172 行）
const ROSAI_ROW = { rosai_ryoyo: 165, rosai_kyugyo: 166, rosai_shogai: 167, rosai_kaigo: 169, pension: 170 };

// state・計算結果（view）から書き込みの一覧を作る
//   opts: { side: 'plaintiff'…, override: true（充当額をアプリの見解で書き込む）, remarks: true（理由等・備考の欄にその旨を書く）, writeCase: true, today: 'YYYY-MM-DD' }
export function buildWrites(state, view, opts) {
  const S = SIDES[opts.side] || SIDES.plaintiff;
  const out = { [SHEETS.case]: [], [SHEETS.damages]: [], [SHEETS.bills]: [] };
  const put = (sheet, cell, value) => out[sheet].push({ cell, value });
  const D = (cell, value) => put(SHEETS.damages, cell, value);
  const B = (cell, value) => put(SHEETS.bills, cell, value);
  const C = (cell, value) => put(SHEETS.case, cell, value);
  const k = state.case, d = state.detail, b = state.basic;
  const notes = [];

  // ---- 表題 ----
  if (opts.today) {
    D('J2', dv(opts.today)); B('L2', dv(opts.today));
    if (opts.writeCase) C('O3', dv(opts.today));
  }
  if (k.author) { D('J3', k.author); B('L3', k.author); if (opts.writeCase) C('O4', k.author); }

  // ---- 事案の概要 ----
  if (opts.writeCase) {
    if (k.caseNo) C('D3', k.caseNo);
    if (k.plaintiff) C('D4', `原告　${k.plaintiff}`);
    if (k.defendant) C('D5', `被告　${k.defendant}`);
    if (isDate(b.accidentDate)) C('E11', dv(b.accidentDate));
    if (/^\d{1,2}:\d{2}$/.test(k.time || '')) { const [h, m] = k.time.split(':').map(Number); C('F11', (h * 60 + m) / 1440); }
    if (k.place) C('I11', k.place);
    if (k.evidence) C('N11', k.evidence);
    if (k.scene) C('E12', k.scene);
    k.vehicles.slice(0, MAX.vehicles).forEach((v, i) => {
      const r = 13 + i * 2;
      if (v.side) C(`E${r}`, v.side);
      if (v.type) C(`F${r}`, v.type);
      if (v.regNo) C(`K${r}`, v.regNo);
      if (v.driver) C(`G${r + 1}`, v.driver);
      if (v.owner) C(`K${r + 1}`, v.owner);
    });
    if (k.manner) C('E23', k.manner);
    k.liability.slice(0, MAX.liability).forEach((l, i) => {
      const r = 27 + i * 2;
      if (l.subject) C(`D${r}`, l.subject);
      if (l.basis) C(`E${r}`, l.basis);
      if (l.detail) C(`E${r + 1}`, l.detail);
      if (l.evidence) C(`N${r}`, l.evidence);
    });
    if (isDate(k.birth)) C('I38', dv(k.birth));
    if (k.job) C('I39', k.job);
    if (k.injury) C('E40', k.injury);
    k.treatments.slice(0, MAX.treatments).forEach((t, i) => {
      const r = 42 + i;
      if (t.name) C(`E${r}`, t.name);
      if (t.kind) C(`I${r}`, t.kind);
      if (isDate(t.start)) C(`J${r}`, dv(t.start));
      if (isDate(t.end)) C(`K${r}`, dv(t.end));
    });
    if (k.fixedLabel === '死亡日') C('D69', '死亡日');
    if (isDate(k.fixedDate)) C('E69', dv(k.fixedDate));
    k.sequelae.slice(0, MAX.sequelae).forEach((q, i) => {
      const r = 72 + i;
      const jt = gradeText(q.jibaiCode, q.jibaiNo), ct = q.same ? jt : gradeText(q.claimCode, q.claimNo);
      if (q.part) C(`E${r}`, q.part);
      if (jt) C(`I${r}`, jt);
      if (ct) C(`K${r}`, ct);
    });
    // 後遺障害についての原告側の主張：入れていなければ、後遺障害が二以上あるときの採用する等級（併合等級）を書く
    const ag = adoptedGrade(k);
    const graded = k.sequelae.filter((q) => { const c = q.same ? q.jibaiCode : q.claimCode; return c && c !== 'none'; }).length;
    if (k.sequelaeClaim) C('F78', k.sequelaeClaim);
    else if (graded >= 2 && ag.code) C('F78', `併合${gradeText(ag.code, '')}`);
    if (k.other) C('E79', k.other);
  }

  // ---- 治療費等集計表 ----
  const plaintiffSide = (opts.side || 'plaintiff') === 'plaintiff';
  if (d.enabled) {
    d.bills.slice(0, MAX.bills).forEach((x, i) => {
      const r = 8 + i;
      if (x.hospital) B(`D${r}`, x.hospital);
      if (/^\d{4}-\d{2}$/.test(x.ym || '')) B(`E${r}`, dateSerial(`${x.ym}-01`));
      if (num(x.inDays) !== null) B(`F${r}`, num(x.inDays));
      if (num(x.outDays) !== null) B(`G${r}`, num(x.outDays));
      if (num(x.amount) !== null) B(`${S.bill}${r}`, num(x.amount));
      if (x.evidence && S.billEvidence) B(`${S.billEvidence}${r}`, x.evidence);
      if (x.note) B(`${S.billNote}${r}`, x.note);
    });
    const comp = computeDetail(d, k, { accidentDate: b.accidentDate, rate: view.input.rate });
    comp.transportRows.slice(0, MAX.transport).forEach((x, i) => {
      const r = 111 + i;
      if (x.hospital) B(`D${r}`, x.hospital);
      const ow = x.car ? (x.oneWayCost || null) : num(x.oneWay);
      if (ow !== null) B(`E${r}`, ow);
      if (x.days !== '' && x.days !== undefined) B(`G${r}`, num(x.days));
      if (!plaintiffSide) B(`${S.bill}${r}`, x.amount);
      if (x.evidence && S.billEvidence) B(`${S.billEvidence}${r}`, x.evidence);
      const tn = [x.car ? `自家用車 片道${x.km}km × ${x.perKm}円/km` : '', x.note].filter(Boolean).join('。');
      if (tn) B(`${S.billNote}${r}`, tn);
    });

    // ---- 損害額一覧表：損害項目 ----
    const A = (row, amount, reason, evidence) => {
      if (amount !== null && amount !== undefined) D(`${S.amount}${row}`, amount);
      if (reason) D(`${S.reason}${row}`, reason);
      if (evidence && S.evidence) D(`${S.evidence}${row}`, evidence);
    };
    if (!plaintiffSide) { A(7, comp.items.bills || null); A(11, comp.items.transport || null); }
    if (num(d.brace.amount)) A(8, num(d.brace.amount), d.brace.reason, d.brace.evidence);
    if (comp.hospMisc.amount) A(9, comp.hospMisc.amount, d.hospMisc.reason || `${Number(num(d.hospMisc.daily)).toLocaleString('ja-JP')}円×${comp.hospMisc.days}日`, d.hospMisc.evidence);
    if (comp.hospCare.amount) A(10, comp.hospCare.amount, d.hospCare.reason || `${Number(num(d.hospCare.daily)).toLocaleString('ja-JP')}円×${comp.hospCare.days}日`, d.hospCare.evidence);
    const rows = (list, first, max, labelKey = 'label') => list.slice(0, max).forEach((x, i) => {
      const r = first + i;
      if (x[labelKey]) D(`E${r}`, x[labelKey]);
      A(r, num(x.amount), x.reason, x.evidence);
    });
    rows(comp.lists.medicalOther, 12, MAX.medicalOther);
    rows(comp.lists.care, 22, MAX.care);
    if (comp.lists.medicalOther.length > MAX.medicalOther) notes.push('「その他の療養費」（通院付添費を含む）の行が共通書式の空き行より多いため、書き込めなかった行があります。');
    if (comp.lists.care.length > MAX.care) notes.push('「介護費」（既払介護費・将来介護費を含む）の行が共通書式の空き行より多いため、書き込めなかった行があります。');
    rows(d.otherActive, 31, MAX.otherActive);
    rows(d.otherPassive, 39, MAX.otherPassive);
    rows(d.solatium, 44, MAX.solatium, 'kind');
    if (d.kyugyo.reason || d.kyugyo.evidence) A(37, null, d.kyugyo.reason, d.kyugyo.evidence);
    if (d.ippitsu.reason || d.ippitsu.evidence) A(38, null, d.ippitsu.reason, d.ippitsu.evidence);
    if (!plaintiffSide) { A(37, comp.items.kyugyo || null); A(38, comp.items.ippitsu || null); }

    // 休業損害計算欄（116〜130 行）
    d.kyugyo.periods.forEach((p, i) => {
      const r = 116 + i * 5;
      const kp = comp.kPeriods[i];
      if (isDate(p.end)) D(`${S.end}${r}`, dv(p.end));
      if (!plaintiffSide && isDate(kp.start)) D(`${S.amount}${r}`, dv(kp.start));
      if (num(p.daily) !== null) D(`${S.amount}${r + 1}`, num(p.daily));
      D(`E${r + 2}`, p.mode === '休業日数' ? '休業日数' : '休業期間');
      if (p.mode === '休業日数' || !plaintiffSide) D(`${S.amount}${r + 2}`, kp.days);
      if (num(p.rate) !== null) D(`${S.amount}${r + 3}`, num(p.rate) / 100);
    });
    // 逸失利益算定欄（135〜160 行）
    d.ippitsu.periods.forEach((p, i) => {
      const r = 135 + i * 9;
      if (num(p.income) !== null) D(`${S.amount}${r}`, num(p.income));
      if (num(p.lossRate) !== null) D(`${S.amount}${r + 1}`, num(p.lossRate) / 100);
      if (num(p.livingRate) !== null) D(`${S.amount}${r + 2}`, num(p.livingRate) / 100);
      if (num(p.endAge) !== null) D(`${S.amount}${r + 4}`, num(p.endAge));
    });
  }
  // 費目ごとの金額を、費目に対応する行へ直接書く（治療費・休業損害・逸失利益は共通書式の式を上書きする）。
  // off は、同じ欄で詳しい入力が使っている行数（その下の空き行から書く）
  const writeSimple = (ds, off = {}) => {
    const one = (row, list) => {
      if (!list.length) return;
      D(`${S.amount}${row}`, list.reduce((t, x) => t + num(x.amount), 0));
      const t = list.map((x) => x.label).filter(Boolean).join('、');
      if (t) D(`${S.reason}${row}`, t);
    };
    const many = (first, max, list, label, used = 0) => {
      list.slice(0, Math.max(0, max - used)).forEach((x, i) => {
        D(`E${first + used + i}`, x.label || label);
        D(`${S.amount}${first + used + i}`, num(x.amount));
      });
      if (list.length > max - used) notes.push(`「${label}」の行が共通書式の空き行より多いため、書き込めなかった行があります。`);
    };
    const g = (k) => ds.filter((x) => x.group === k);
    one(7, g('medical'));
    many(12, MAX.medicalOther, g('medical_other'), 'その他の療養費', off.medicalOther);
    many(22, MAX.care, g('care'), '介護費', off.care);
    many(31, MAX.otherActive, [...g('funeral'), ...g('other')], 'その他積極損害', off.otherActive);
    one(37, g('kyugyo'));
    one(38, g('ippitsu'));
    many(39, MAX.otherPassive, g('negative'), 'その他消極損害', off.otherPassive);
    many(44, MAX.solatium, g('solatium'), '慰謝料', off.solatium);
  };
  if (d.enabled) {
    // 詳しい入力がない費目は、費目ごとの金額を書く
    const m = mergeDamages(d, state.damages, k, { accidentDate: b.accidentDate, rate: view.input.rate });
    if (m.simple.length) {
      writeSimple(m.simple, { medicalOther: d.tsukisoi.length + d.medicalOther.length, care: d.carePast.length + d.careFuture.length + d.care.length, otherActive: d.otherActive.length, otherPassive: d.otherPassive.length, solatium: d.solatium.length });
      notes.push(`共通書式に沿った入力がない費目（${[...new Set(m.simple.map((x) => GROUPS[x.group]))].join('、')}）は、「費目ごとの金額」の入力を書き込みました。`);
    }
  } else {
    writeSimple(state.damages.filter((x) => num(x.amount)));
    notes.push('損害は「費目ごとの金額」の入力から書き込みました。治療費等集計表・休業損害計算欄・逸失利益算定欄は使っていません（詳しく書き込むときは、「計算」の画面の「損害額の入れ方」で「共通書式に沿った入力から計算する」を選んでください）。');
  }

  // ---- 素因減額・過失相殺 ----
  D(`${S.amount}50`, (num(b.predispositionPercent) || 0) / 100);
  D(`${S.amount}53`, (num(b.negligencePercent) || 0) / 100);

  // ---- 損害の填補等 ----
  const r = view.r, input = view.input;
  const pays = input.payments;
  const byType = (t) => pays.filter((p) => p.type === t);
  const sumPaid = (list) => list.reduce((s, p) => s + p.amount, 0);
  const subFor = (p) => r.subrogation.find((x) => x.index === p._index && x.type === p.type);
  // 支払ごとに、計算の記録（弁済）の行を 1 つずつ割り当てる（同じ日・同じ種類の支払が複数あっても二重に数えない）
  const usedLog = new Set();
  const logOf = new Map();
  const payLog = (p) => {
    if (logOf.has(p)) return logOf.get(p);
    const i = r.log.findIndex((l, j) => !usedLog.has(j) && !l.fromJinsho && l.date === p.date && l.type === p.type && l.amount === p.amount && (l.toPrincipal !== undefined || l.step.startsWith('弁済（元本')));
    if (i >= 0) usedLog.add(i);
    const l = i >= 0 ? r.log[i] : null;
    logOf.set(p, l);
    return l;
  };
  // 法定充当・元本充当で元本に充てた額
  const principalPart = (p) => { const l = payLog(p); return l ? (l.toPrincipal ?? l.amount ?? 0) : 0; };
  const legalNote = (p) => {
    // 支払ごとに支払日と支払額を書く（読み込み直したときに既払金として戻せるように）
    const l = payLog(p);
    if (!l) return '';
    if (l.toInterest) return `${p.date} 支払 ${yen(p.amount)}（うち遅延損害金 ${yen(l.toInterest)}、元本 ${yen(l.toPrincipal)}）`;
    const how = l.step.includes('確定遅延損害金') ? '確定遅延損害金は別に請求' : l.step.includes('免除') ? '遅延損害金は請求しない' : '法定充当';
    return `${p.date} 支払 ${yen(p.amount)}（元本に充当・${how}）`;
  };
  const opinion = [];
  const o = view.opt;
  // 計算で採った考え方を、それが関係する行にだけ書く（書面に書くので、論点番号・案の記号・アプリ名は使わない）
  const rosaiPos = [
    ...(pays.some((p) => p.type === 'rosai_ryoyo') ? [positionText('U10', o.U10)] : []),
    ...(pays.some((p) => ['rosai_kyugyo', 'rosai_shogai', 'rosai_izoku'].includes(p.type)) ? [positionText('U1', o.U1)] : []),
    ...(pays.some((p) => p.type === 'pension') && (input.negligence || input.predisposition) ? [positionText('U9', o.U9)] : []),
  ].join('。');
  const socialPos = (p) => [
    ...(BENEFITS[p.type]?.order === 'U2' && input.negligence ? [positionText('U2', o.U2)] : []),
    ...(BENEFITS[p.type]?.order === 'U2' ? [positionText('U6', o.U6)] : []),
  ].join('。');
  const withPos = (t, pos) => [t, pos].filter(Boolean).join('。');

  // 理由等（試算欄では備考）への記載。opts.remarks が false なら書かない
  const Note = (cell, text) => { if (opts.remarks !== false) D(cell, text); };

  // 素因減額・過失相殺の減額（51・54 行）。上書きのときは、アプリが費目ごとに計算した減額を値で書く
  // （共通書式は合計額に割合を掛けて減額の円未満を切り捨てる式なので、そのままだと数円ずれることがある）
  if (opts.override) {
    const roundLabel = state.options.rounding === 'floor' ? '切り捨て' : '四捨五入';
    D(`${S.amount}51`, -(r.damageTotal - r.afterPredisposition));
    D(`${S.amount}54`, -(r.afterPredisposition - r.afterNegligence));
    if (input.predisposition) Note(`${S.reason}51`, `費目ごとに素因減額をし、円未満を${roundLabel}した額の合計`);
    if (input.negligence) Note(`${S.reason}54`, `費目ごとに過失相殺をし、円未満を${roundLabel}した額の合計`);
  }
  // 任意保険金（治療費／その他）
  const nini = byType('nini');
  const niniT = nini.filter((p) => state.payments[p._index]?.niniKind === 'treatment');
  const niniO = nini.filter((p) => state.payments[p._index]?.niniKind !== 'treatment');
  const niniVal = (list) => (opts.override ? list.reduce((s, p) => s + principalPart(p), 0) : sumPaid(list));
  if (niniT.length) { D(`${S.amount}56`, -niniVal(niniT)); if (opts.override) { const t = niniT.map(legalNote).filter(Boolean).join('、'); if (t) Note(`${S.reason}56`, t); } }
  if (niniO.length) { D(`${S.amount}57`, -niniVal(niniO)); if (opts.override) { const t = niniO.map(legalNote).filter(Boolean).join('、'); if (t) Note(`${S.reason}57`, t); } }

  // 労災保険金等（給付額は充当欄 165〜172 行へ。上書きのときは 58 行に充当額を直接書く）
  const rosai = pays.filter((p) => ROSAI_ROW[p.type] || p.type === 'rosai_izoku');
  const rows165 = {};
  for (const p of rosai) { const row = ROSAI_ROW[p.type] || 172; rows165[row] = (rows165[row] || 0) + p.amount; }
  for (const [row, v] of Object.entries(rows165)) D(`${S.amount}${row}`, v);
  if (rows165[172]) D('D172', '消極損害');
  if (pays.some((p) => p.type === 'pension')) Note(`${S.reason}170`, '障害（遺族）基礎年金・厚生年金の合計');
  if (opts.override && rosai.length) {
    const used = rosai.reduce((s, p) => s + (subFor(p)?.amount || 0), 0);
    D(`${S.amount}58`, -used);
    Note(`${S.reason}58`, withPos(`給付額 ${yen(sumPaid(rosai))}、充当額 ${yen(used)}（給付と同一の事由の損害からのみ控除）`, rosaiPos));
  }

  // 人身傷害保険金（上書きのときは 59 行に代位の範囲を直接書く）
  const jinsho = byType('jinsho');
  if (jinsho.length) {
    D(`${S.amount}185`, sumPaid(jinsho));
    if (opts.override && r.jinsho) {
      D(`${S.amount}59`, -r.jinsho.subrogationRange);
      Note(`${S.reason}59`, `支払額 ${yen(r.jinsho.paid + (r.jinsho.excess || 0))}、充当額 ${yen(r.jinsho.subrogationRange)}（裁判基準差額説${r.jinsho.excess ? `。人傷保険金額を超える ${yen(r.jinsho.excess)} は自賠責保険金の立替払として自賠責欄に計上` : ''}）`);
    }
  }

  // 自賠責保険金
  const jibai = byType('jibai');
  const jibaiFromJinsho = opts.override && r.jinsho?.excess ? r.log.filter((l) => l.fromJinsho).reduce((s, l) => s + (l.toPrincipal || 0), 0) : 0;
  if (jibai.length || jibaiFromJinsho) {
    const v = opts.override ? jibai.reduce((s, p) => s + principalPart(p), 0) + jibaiFromJinsho : sumPaid(jibai);
    D(`${S.amount}60`, -v);
    if (opts.override) { const t = jibai.map(legalNote).filter(Boolean).join('、'); if (t || jibaiFromJinsho) Note(`${S.reason}60`, `${[t, jibaiFromJinsho ? `人身傷害保険会社の立替払のうち元本 ${yen(jibaiFromJinsho)}` : ''].filter(Boolean).join('、')}。遅延損害金に充当した分を除き、元本に充当した額を記載`); }
  }

  // 共通書式に欄のない給付（健保・介護保険・葬祭料など）は 61〜67 行に入れる
  const others = pays.filter((p) => BENEFITS[p.type]?.social && !ROSAI_ROW[p.type] && p.type !== 'rosai_izoku');
  others.slice(0, 7).forEach((p, i) => {
    const row = 61 + i;
    const used = subFor(p)?.amount ?? p.amount;
    D(`E${row}`, BENEFITS[p.type].label.replace(/（.*$/, '') + (p.futureCare ? '（将来分）' : ''));
    D(`${S.amount}${row}`, -used);
    // 介護保険の将来の給付見込み（U12 案B）は、まだ給付がないので日付を書かない（読み込みでも既払金にしない）
    Note(`${S.reason}${row}`, p.futureCare
      ? `将来の給付見込み（将来介護費と同じ係数で現在の額に直したもの） ${yen(p.amount)}、控除額 ${yen(used)}（${positionText('U12', 'B')}）`
      : withPos(`${p.date} 給付 ${yen(p.amount)}、控除額 ${yen(used)}`, socialPos(p)));
  });
  if (others.length > 7) notes.push('共通書式の「損害の填補等」の空き行が足りないため、8 件目以降の給付は書き込んでいません。');

  // 弁護士費用
  if (r.attorney) D(`${S.amount}73`, r.attorney);

  // ---- 物的損害（76〜105 行） ----
  if (propertyInUse(state)) {
    const pc = propertyOf(state);
    const PA = (row, amount, reason, evidence) => {
      if (amount !== null && amount !== undefined) D(`${S.amount}${row}`, amount);
      if (reason) D(`${S.reason}${row}`, reason);
      if (evidence && S.evidence) D(`${S.evidence}${row}`, evidence);
    };
    for (const x of pc.rows) {
      if (!x.row) continue;
      if (!x.fixed) D(`E${x.row}`, x.label);
      if (x.fixed && !x.amount && !x.reason) continue;
      PA(x.row, x.amount, x.reason, x.evidence);
    }
    D(`${S.amount}${PROP_ROWS.rate}`, pc.ratePercent / 100);
    // 車両保険金（94 行）：金額の欄に支払額の全額を控除として書き、理由等の欄（表示形式が「支払額」）に支払額を書く。
    // 95 行に、過失割合分に充当される額（控除しない額）を正の数で書き戻し、理由等（試算の欄では備考）に考え方を書く。
    // 合わせた控除額は、保険会社が代位する額になる（控除後の額は代位額だけを控除したときと同じ）
    let nextPaid = PROP_ROWS.paidFirst;
    if (pc.insurance.paid) {
      const u13 = state.options.U13 || 'A';
      D(`${S.amount}${PROP_ROWS.insurance}`, -pc.insurance.paid);
      D(`${S.reason}${PROP_ROWS.insurance}`, pc.insurance.paid);
      if (pc.insurance.evidence && S.evidence) D(`${S.evidence}${PROP_ROWS.insurance}`, pc.insurance.evidence);
      if (pc.insurance.addBack) {
        D(`E${nextPaid}`, ADDBACK_LABEL);
        D(`${S.amount}${nextPaid}`, pc.insurance.addBack);
        Note(`${S.reason}${nextPaid}`, insuranceNote(pc, positionText('U13', u13)));
        nextPaid++;
      }
      notes.push(`物損：共通書式の車両保険金の行（${PROP_ROWS.insurance} 行）に支払額 ${yen(pc.insurance.paid)} を控除として書き、${pc.insurance.addBack ? `${PROP_ROWS.paidFirst} 行に過失割合分への充当 ${yen(pc.insurance.addBack)} を書き戻しました（差し引きの控除額は、保険会社が代位する ${yen(pc.insurance.subrogation)}）${opts.remarks !== false ? `。考え方を「${S.reasonLabel}」欄に記載しています` : ''}` : '過失割合分への充当はありません（控除額は支払額の全額）'}（論点 U13 案${u13}）。`);
    }
    const room = PROP_ROWS.paidLast - nextPaid + 1;
    pc.paid.slice(0, room).forEach((x, i) => {
      const row = nextPaid + i;
      D(`E${row}`, x.label);
      D(`${S.amount}${row}`, -x.amount);
      D(`${S.reason}${row}`, x.amount);
    });
    if (pc.paid.length > room) notes.push(`物損：相手方の保険金などの行が共通書式の空き行（${room} 行）より多いため、書き込めない行があります。`);
    if (pc.attorney) D(`${S.amount}${PROP_ROWS.attorney}`, pc.attorney);
    if (pc.judge.totalLoss) notes.push('物損：経済的全損として、車両修理費に代えて買換差額・登録手続関係費を書き込みました。');
    notes.push(...pc.notes.map((t) => `物損：${t}`));
  }

  if (opts.override) notes.push(`労災保険金等・人身傷害保険金・自賠責保険金・任意保険金の欄は、共通書式の自動計算・入力に代えて、アプリで選んだ見解による充当額（元本に充てた額）を書き込みました${opts.remarks !== false ? `（その旨を「${S.reasonLabel}」欄に記載）` : ''}。「控除後」の額は、アプリの残元本と同じになります（素因減額・過失相殺の端数の違いを除く）。`);
  if (opts.override && r.interestArrears) notes.push(`充当しきれなかった遅延損害金 ${yen(r.interestArrears)} は、共通書式に欄がないので書き込んでいません。`);
  if (opts.override && r.fixedInterest) notes.push(`元本に充当した額についての確定遅延損害金 ${yen(r.fixedInterest)} は、共通書式に欄がないので書き込んでいません。`);
  if (!opts.override) notes.push('労災保険金等・人身傷害保険金の充当額は、共通書式の自動計算（労災は過失相殺後に控除、療養費に通院交通費等を含む、人傷は差額説）によります。');
  if (opts.override && (input.predisposition || input.negligence)) notes.push('素因減額・過失相殺の減額の欄も、アプリで費目ごとに計算した額を値で書き込みました（共通書式の式は合計額に割合を掛けて減額の円未満を切り捨てるので、そのままだと数円ずれることがあるため）。');
  if (!opts.override && (input.predisposition || input.negligence)) notes.push('共通書式の素因減額・過失相殺は合計額に対して減額の円未満を切り捨てるので、費目ごとに計算するアプリの結果と数円ずれることがあります。');
  return { cells: out, notes };
}

// 読み込ませた共通書式が空のひな形か（入力欄に値が入っていないか）を確かめる。
// 空でないもの（事件の内容が入ったもの）は、このブラウザに覚えさせない。
const BLANK_CHECK = {
  [SHEETS.case]: ['I11', 'E12', 'E23', 'I39', 'E40', 'E42', 'E72'],
  [SHEETS.damages]: ['F8', 'F9', 'F10', 'F12', 'F22', 'F31', 'F39', 'F44', 'F45', 'F56', 'F57', 'F60', 'F73', 'F117', 'F135', 'F78', 'F80', 'F81', 'F94', 'F95'],
  [SHEETS.bills]: ['E8', 'F8', 'G8', 'H8', 'H9', 'D111', 'E111'],
};
export async function checkTemplate(JSZip, data) {
  const bad = await nonBlankCells(JSZip, data, BLANK_CHECK);
  const missing = bad.filter((x) => !x.includes('!'));
  if (missing.length) return { ok: false, blank: false, message: `共通書式のシートが見つかりません：${missing.join('、')}（共通書式のファイルか、版を確かめてください）` };
  return { ok: true, blank: !bad.length, filled: bad };
}
