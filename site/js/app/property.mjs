// 物損（共通書式「損害額一覧表」の物的損害の欄。76〜105 行）
//   損害（78〜88 行）→ 小計 → 過失相殺 → 損害の填補等（94 行 車両保険金、95〜98 行）→ 控除後 → 弁護士費用 → 合計
// 人身損害とは別に計算する（遅延損害金・充当の計算はしない）。DOM を使わないので、テストからも読める。

// 共通書式の物損の行
export const PROP_ROWS = { repair: 78, tow: 79, rental: 80, freeFirst: 81, freeLast: 88, subtotal: 90, rate: 91, negligence: 92, after: 93, insurance: 94, paidFirst: 95, paidLast: 98, deducted: 100, attorney: 104, total: 105 };
export const PROP_FREE_ROWS = PROP_ROWS.freeLast - PROP_ROWS.freeFirst + 1;   // 8 行
export const PROP_PAID_ROWS = PROP_ROWS.paidLast - PROP_ROWS.paidFirst + 1;   // 4 行

// 「計算」の画面の「物損（費目ごと）」で選ぶ費目（共通書式の物的損害の行に対応）
export const PROP_KINDS = { repair: '車両修理費', totalLoss: '買換差額', buyCost: '登録手続関係費', tow: 'レッカー費用', rental: '代車費用', hyoka: '評価損', kyusha: '休車損', extra: 'その他' };
const FIXED_ROW = { repair: PROP_ROWS.repair, tow: PROP_ROWS.tow, rental: PROP_ROWS.rental };

export const TOTAL_LOSS_MODES = { auto: '自動で判定する（修理費が時価額と買替諸費用の合計を超えるとき経済的全損）', yes: '経済的全損とする', no: '経済的全損としない（修理費による）' };

export function emptyProperty() {
  return {
    enabled: false,          // 共通書式に沿った入力（この物損の欄）を使うか。false なら「計算」の画面の「物損（費目ごと）」だけを使う
    negligencePercent: '',   // 空欄なら「計算」の画面の過失割合
    repair: { amount: '', reason: '', evidence: '', cover: '' },
    totalLoss: { mode: 'auto', market: '', salvage: '', buyCost: '', reason: '', evidence: '', cover: '', buyCover: '' },
    tow: { amount: '', reason: '', evidence: '', cover: '' },
    rental: { daily: '', days: '', amount: '', reason: '', evidence: '', cover: '' },
    hyoka: { percent: '', amount: '', reason: '', evidence: '', cover: '' },
    kyusha: { daily: '', days: '', amount: '', reason: '', evidence: '', cover: '' },
    extra: [],   // その他の損害（自由に入れる）
    insurance: { paid: '', deductible: '', date: '', evidence: '' },   // 自分の車両保険から受けた保険金
    paid: [],    // 相手方の対物賠償保険金など、弁済として全額を控除するもの
    attorney: '',
  };
}

const num = (v) => {
  if (v === null || v === undefined) return NaN;
  const s = String(v).replace(/[０-９．－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[,，\s円%％]/g, '');
  return s === '' ? NaN : Number(s);
};
const amt = (v) => { const n = num(v); return Number.isFinite(n) ? Math.round(n) : 0; };
const has = (v) => Number.isFinite(num(v));
const yen = (n) => `${Math.round(n).toLocaleString('ja-JP')}円`;
// 額 × 百分率 の円未満切り捨て（共通書式の =-INT(F90*F91) と同じ。浮動小数点の誤差を避けるため整数で計算する）
export const floorPct = (base, percent) => {
  const p = Math.round((Number.isFinite(percent) ? percent : 0) * 1000);   // 小数第3位まで
  return Math.floor((base * p) / 100000 + 1e-9);
};

// 車両保険金の代位の対象とする損害（U13）。案A は車両損害（修理費・経済的全損のときの買換差額と買替諸費用）、案B は物損全体
const COVER_A = new Set(['repair', 'totalLoss', 'buyCost']);
export const defaultCover = (key, u13) => (u13 === 'B' ? true : COVER_A.has(key));
const coverOf = (flag, key, u13) => (flag === 'yes' ? true : flag === 'no' ? false : defaultCover(key, u13));

// 経済的全損の判定と、損害の行
//   simple：「物損（費目ごと）」の行 [{ kind, label, amount, cover }]。useDetail が false なら共通書式に沿った入力は使わない。
//   費目ごとに、共通書式に沿った入力に金額があればそれを、なければ「物損（費目ごと）」の行を使う（人損の mergeDamages と同じ）
export function computeProperty(p, { negligencePercent = '', u13 = 'A', simple = [], useDetail = true } = {}) {
  if (!useDetail) p = { ...emptyProperty(), negligencePercent: p.negligencePercent, insurance: p.insurance, paid: p.paid, attorney: p.attorney };
  const rows = [];
  const add = (key, label, amount, reason, evidence, flag, extra = {}) => rows.push({ key, label, amount, reason: reason || '', evidence: evidence || '', cover: coverOf(flag, key, u13), coverFlag: flag || '', src: 'detail', ...extra });

  // 経済的全損
  const repair = amt(p.repair.amount);
  const tl = p.totalLoss;
  const market = amt(tl.market), salvage = amt(tl.salvage), buyCost = amt(tl.buyCost);
  const threshold = market + buyCost;
  const autoTotal = has(tl.market) && repair > threshold;
  const totalLoss = tl.mode === 'yes' ? true : tl.mode === 'no' ? false : autoTotal;
  const judge = { repair, market, salvage, buyCost, threshold, auto: autoTotal, totalLoss, decided: tl.mode !== 'auto' ? 'manual' : has(tl.market) ? 'auto' : 'none' };

  // 78 行：車両修理費（経済的全損のときは計上しない）
  if (totalLoss) {
    const why = repair ? `経済的全損のため計上しない（修理費 ${yen(repair)}${judge.decided === 'auto' ? ` ＞ 時価額 ${yen(market)}＋買替諸費用 ${yen(buyCost)}` : ''}）` : '';
    add('repair', '車両修理費', 0, why, p.repair.evidence, p.repair.cover, { row: PROP_ROWS.repair, fixed: true, excluded: true });
  } else {
    add('repair', '車両修理費', repair, p.repair.reason, p.repair.evidence, p.repair.cover, { row: PROP_ROWS.repair, fixed: true });
  }
  add('tow', 'レッカー費用', amt(p.tow.amount), p.tow.reason, p.tow.evidence, p.tow.cover, { row: PROP_ROWS.tow, fixed: true });
  const dailyTimes = (x) => (has(x.amount) ? { amount: amt(x.amount), how: '' } : has(x.daily) && has(x.days) ? { amount: amt(x.daily) * amt(x.days), how: `${amt(x.daily).toLocaleString('ja-JP')}円×${amt(x.days)}日` } : { amount: 0, how: '' });
  const rental = dailyTimes(p.rental);
  add('rental', '代車費用', rental.amount, p.rental.reason || rental.how, p.rental.evidence, p.rental.cover, { row: PROP_ROWS.rental, fixed: true });

  // 81 行から：買換差額・登録手続関係費・評価損・休車損・その他（金額のある行だけ）
  const free = [];
  if (totalLoss) {
    const diff = Math.max(0, market - salvage);
    free.push(['totalLoss', '買換差額', diff, tl.reason || `車両時価額 ${yen(market)}${salvage ? `−売却代金 ${yen(salvage)}` : ''}（経済的全損）`, tl.evidence, tl.cover]);
    if (buyCost) free.push(['buyCost', '登録手続関係費', buyCost, '買替諸費用（登録手続関係費等）', tl.evidence, tl.buyCover]);
  }
  const h = p.hyoka;
  const hyokaBase = totalLoss ? 0 : repair;
  const hyoka = has(h.amount) ? amt(h.amount) : has(h.percent) ? floorPct(hyokaBase, num(h.percent)) : 0;
  if (hyoka) free.push(['hyoka', '評価損', hyoka, h.reason || (!has(h.amount) && has(h.percent) ? `修理費 ${yen(hyokaBase)}×${num(h.percent)}%` : ''), h.evidence, h.cover]);
  const ky = dailyTimes(p.kyusha);
  if (ky.amount) free.push(['kyusha', '休車損', ky.amount, p.kyusha.reason || ky.how, p.kyusha.evidence, p.kyusha.cover]);
  p.extra.forEach((x, i) => { if (amt(x.amount) || x.label) free.push([`extra.${i}`, x.label || 'その他', amt(x.amount), x.reason, x.evidence, x.cover]); });
  const notes = [];
  // 「物損（費目ごと）」の行：共通書式に沿った入力に金額のない費目だけを使う
  const detailHas = (kind) => (kind === 'extra' ? p.extra.some((x) => amt(x.amount)) : kind === 'buyCost' ? totalLoss && buyCost > 0 : kind === 'totalLoss' ? totalLoss : kind === 'hyoka' ? hyoka > 0 : kind === 'kyusha' ? ky.amount > 0 : kind === 'rental' ? rental.amount > 0 : kind === 'tow' ? amt(p.tow.amount) > 0 : kind === 'repair' ? repair > 0 || totalLoss : false);
  const simpleRows = simple.filter((x) => amt(x.amount) && PROP_KINDS[x.kind] && !(useDetail && detailHas(x.kind)));
  const shadowed = new Set(simple.filter((x) => amt(x.amount) && PROP_KINDS[x.kind] && useDetail && detailHas(x.kind)).map((x) => x.kind));
  for (const kind of ['repair', 'tow', 'rental']) {
    const list = simpleRows.filter((x) => x.kind === kind);
    if (!list.length) continue;
    const i = rows.findIndex((r) => r.key === kind);
    const r2 = { key: kind, label: PROP_KINDS[kind], amount: list.reduce((t, x) => t + amt(x.amount), 0), reason: list.map((x) => x.label).filter(Boolean).join('、'), evidence: '', cover: coverOf(list[0].cover, kind, u13), coverFlag: list[0].cover || '', src: 'simple', row: FIXED_ROW[kind], fixed: true };
    rows.splice(i, 1, r2);
  }
  for (const x of simpleRows.filter((y) => !FIXED_ROW[y.kind])) free.push([x.kind, x.kind === 'extra' ? (x.label || 'その他') : PROP_KINDS[x.kind], amt(x.amount), x.kind === 'extra' ? '' : x.label, '', x.cover, 'simple']);
  free.forEach(([key, label, amount, reason, evidence, flag, src], i) => {
    const row = i < PROP_FREE_ROWS ? PROP_ROWS.freeFirst + i : null;
    add(key.startsWith('extra.') ? 'extra' : key, label, amount, reason, evidence, flag, { row, id: key, src: src || 'detail' });
  });
  if (free.length > PROP_FREE_ROWS) notes.push(`物損の損害の行が共通書式の空き行（${PROP_FREE_ROWS} 行）より多いため、書き込めない行があります。`);
  if (totalLoss && has(h.percent) && !has(h.amount)) notes.push('経済的全損としたので、評価損（修理費に対する割合）は計上していません。');

  // 小計・過失相殺
  const subtotal = rows.reduce((s, r) => s + r.amount, 0);
  const ratePercent = has(negligencePercent) ? num(negligencePercent) : 0;
  const negligence = floorPct(subtotal, ratePercent);
  const afterNeg = subtotal - negligence;

  // 車両保険金：保険法25条（裁判基準差額説）。被保険者が、対応する損害のうち保険金で填補されない部分（免責額・過失相殺分を含む）を優先して回収する
  //   代位額 = max(0, 保険金 − 対応する損害 × 過失割合)。ただし 対応する損害の過失相殺後の額 を上限とする
  const P = amt(p.insurance.paid);
  const covered = rows.filter((r) => r.cover && r.amount > 0);
  const coveredTotal = covered.reduce((s, r) => s + r.amount, 0);
  const coveredFault = floorPct(coveredTotal, ratePercent);
  const coveredAfter = coveredTotal - coveredFault;
  const subrogation = P ? Math.min(coveredAfter, Math.max(0, P - coveredFault)) : 0;
  const insurance = { paid: P, deductible: amt(p.insurance.deductible), date: p.insurance.date || '', evidence: p.insurance.evidence || '', coveredTotal, coveredFault, coveredAfter, subrogation, toFault: P ? Math.min(P, coveredFault) : 0, addBack: P - subrogation, labels: covered.map((r) => r.label) };
  if (P && !coveredTotal) notes.push('車両保険金を入れましたが、代位の対象とする損害（「車両保険の対象」に印のある行）がないので、控除していません。');

  // 相手方の対物賠償保険金など（弁済として全額を控除）
  const paidRows = p.paid.map((x) => ({ label: x.label || '既払金', amount: amt(x.amount), date: x.date || '', note: x.note || '' })).filter((x) => x.amount);
  if (paidRows.length > PROP_PAID_ROWS) notes.push(`物損の既払金の行が共通書式の空き行（${PROP_PAID_ROWS} 行）より多いため、書き込めない行があります。`);
  const paidTotal = paidRows.reduce((s, x) => s + x.amount, 0);
  const deducted = afterNeg - subrogation - paidTotal;
  const attorney = amt(p.attorney);
  return { rows, covered: shadowed, judge, subtotal, ratePercent, negligence, afterNeg, insurance, paid: paidRows, paidTotal, deducted, attorney, total: deducted + attorney, notes, used: subtotal > 0 || P > 0 || paidTotal > 0 };
}

// 物損の計算（過失割合は、物損の欄で入れていなければ「計算」の画面の過失割合）
export function propertyOf(state) {
  const p = state.property;
  const neg = String(p.negligencePercent ?? '').trim() !== '' ? p.negligencePercent : state.basic.negligencePercent;
  return computeProperty(p, { negligencePercent: neg, u13: state.options.U13 || 'A', simple: state.propertyDamages || [], useDetail: !!p.enabled });
}

// 入力があるか（共通書式に書き出すかどうか）
export function hasProperty(p) {
  if (!p) return false;
  const any = (o) => Object.entries(o).some(([k, v]) => !['mode', 'cover', 'buyCover'].includes(k) && typeof v === 'string' && v.trim() !== '');
  return ['repair', 'totalLoss', 'tow', 'rental', 'hyoka', 'kyusha', 'insurance'].some((k) => any(p[k])) || p.extra.length > 0 || p.paid.length > 0 || String(p.attorney).trim() !== '';
}

// 物損を計算・書き出しするか：「物損（費目ごと）」の行、共通書式に沿った入力（使う設定のとき）、車両保険金・既払金・弁護士費用のどれかに入力がある
export function propertyInUse(state) {
  const p = state?.property;
  if (!p) return false;
  const simple = (state.propertyDamages || []).some((x) => amt(x.amount));
  const shared = amt(p.insurance.paid) > 0 || p.paid.some((x) => amt(x.amount)) || amt(p.attorney) > 0;
  return simple || shared || (p.enabled && hasProperty(p));
}

// 共通書式の「損害の填補等」に書く、車両保険金の充当の考え方（95 行の理由等・備考）
export const ADDBACK_LABEL = '車両保険金のうち過失割合分への充当（控除しない）';
// u13Text：対応する損害の範囲についての考え方（model.mjs の positionText('U13', 案)）
export function insuranceNote(pc, u13Text = '') {
  const i = pc.insurance;
  if (!i.paid) return '';
  const over = Math.max(0, i.paid - i.toFault - i.subrogation);
  if (!i.coveredTotal) return `車両保険金 ${yen(i.paid)} に対応する損害がないので、控除しない${u13Text ? `（${u13Text}）` : ''}`;
  return `裁判基準差額説（保険法25条1項2号・2項）。車両保険金 ${yen(i.paid)}${i.deductible ? `（免責 ${yen(i.deductible)}）` : ''}は、まず対応する損害（${i.labels.join('・')}、計 ${yen(i.coveredTotal)}）のうち被保険者の過失割合分（${pc.ratePercent}%、${yen(i.coveredFault)}）に${i.toFault < i.coveredFault ? `、その額に満たない ${yen(i.toFault)} の全額が` : ''}充当され、残り ${yen(i.subrogation)} の範囲で保険会社が代位する${over ? `（代位は対応する損害の過失相殺後の額 ${yen(i.coveredAfter)} が上限なので、これを超える ${yen(over)} も控除しない）` : ''}。支払額 ${yen(i.paid)} − 過失割合分への充当 ${yen(i.addBack)} ＝ 控除額 ${yen(i.subrogation)}。被保険者は、免責額など保険金で填補されない損害を優先して加害者から回収する。${u13Text}`;
}

// 車両保険金の代位の計算の説明（画面と書き出しの備考に使う）
export function insuranceText(c) {
  const i = c.insurance;
  if (!i.paid) return '';
  return `車両保険金 ${yen(i.paid)}${i.deductible ? `（免責 ${yen(i.deductible)}）` : ''}は、まず対応する損害（${i.labels.join('・') || 'なし'}、計 ${yen(i.coveredTotal)}）の過失割合分 ${yen(i.coveredFault)} に充当し、残り ${yen(i.subrogation)} の範囲で保険会社が代位する（保険法25条、裁判基準差額説）`;
}
