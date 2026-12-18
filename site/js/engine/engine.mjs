// hokendaii 計算エンジン
// 方針は docs/spec.md「計算手順」の章。金額は円（整数）。
// 画面（site/js/app/main.mjs）とテスト（tests/engine.mjs）の両方がこのファイルを読む。
// 対応範囲：被害者1人（相続人への按分はアプリ外で行い、相続人ごとに入力する）、費目グループ単位の費目拘束、
//           控除前相殺／控除後相殺、填補時期（不法行為時／支払日）、
//           法定充当・元本充当＋確定遅延損害金・元本充当＋免除、人傷の裁判基準差額説。

const DAY = 86400000;
const parse = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const addYears = (s, n) => `${String(+s.slice(0, 4) + n).padStart(4, '0')}${s.slice(4)}`;
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY);

// 遅延損害金の日数計算方式
//  days_excl : (終期 − 始期) 日 ÷ 365（始期を含まない）
//  days_incl : (終期 − 始期 + 1) 日 ÷ 365（始期を含む）
//  years_plus_days_incl : 満年数 ＋ 残り日数（始期を含む）÷ 365
//  accident_incl : 事故日から始まる区間は事故日を含め、弁済日から始まる区間は翌日から数える（compute が指定）
//  accident_incl_leap : accident_incl と同じ数え方で、うるう年の日を366日で割る（compute が指定）
export function interest(principal, rate, from, to, method = 'days_excl') {
  if (principal <= 0 || parse(to) < parse(from)) return 0;
  if (method === 'days_excl') return Math.floor((principal * rate * daysBetween(from, to)) / 365);
  if (method === 'days_incl') return Math.floor((principal * rate * (daysBetween(from, to) + 1)) / 365);
  if (method === 'years_plus_days_incl') {
    let y = 0;
    while (parse(addYears(from, y + 1)) <= parse(to)) y++;
    const rest = daysBetween(addYears(from, y), to) + 1;
    return Math.floor(principal * rate * y + (principal * rate * rest) / 365);
  }
  if (method === 'leap_incl' || method === 'leap_excl') {
    // 実日数で日割りし、うるう年の日は366日で割る（年をまたぐ区間は年ごとに分けて合算）
    let start = parse(from) + (method === 'leap_excl' ? DAY : 0);
    const stop = parse(to);
    let acc = 0;
    while (start <= stop) {
      const y = new Date(start).getUTCFullYear();
      const yearEnd = Math.min(stop, Date.UTC(y, 11, 31));
      const n = Math.round((yearEnd - start) / DAY) + 1;
      const len = (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 366 : 365;
      acc += (principal * rate * n) / len;
      start = yearEnd + DAY;
    }
    return Math.floor(acc);
  }
  throw new Error(`unknown day-count method: ${method}`);
}

// 給付の種類 → 控除できる費目グループと、填補時期・充当の扱い
// 損害の費目グループ（GROUPS）：
//   medical（治療費）／ medical_other（入院雑費・付添看護費・通院交通費など療養に関連する積極損害）／
//   care（介護費）／ funeral（葬儀費）／ kyugyo（休業損害）／ ippitsu（逸失利益）／ negative（消極損害・内訳を分けない）／
//   solatium（慰謝料）／ other（その他）
// 給付の group：ALL（人損全体）、または費目グループ名、または U1・U10 の選択で変わるもの（関数）
export const GROUPS = {
  medical: '治療費',
  medical_other: '入院雑費・付添看護費・通院交通費等',
  care: '介護費',
  funeral: '葬儀費',
  kyugyo: '休業損害',
  ippitsu: '逸失利益',
  negative: '消極損害（内訳を分けない）',
  solatium: '慰謝料',
  other: 'その他の人損',
};
// U10：労災の療養給付は治療費だけか（A）、療養に関連する積極損害にも及ぶか（B）
const ryoyoCover = (opt) => (opt.U10 === 'B' ? ['medical', 'medical_other'] : ['medical']);
// U1：労災の休業給付・障害給付等を消極損害全体から引くか（A）、対応する費目に限るか（B）
const kyugyoCover = (opt) => (opt.U1 === 'B' ? ['kyugyo', 'negative'] : ['kyugyo', 'ippitsu', 'negative']);
const ippitsuCover = (opt) => (opt.U1 === 'B' ? ['ippitsu', 'negative'] : ['kyugyo', 'ippitsu', 'negative']);
const NEGATIVE = ['kyugyo', 'ippitsu', 'negative'];

export const BENEFITS = {
  jibai:            { label: '自賠責保険金（損害賠償額・仮渡金）', group: 'ALL', timing: 'payment', application: 'option', cases: ['H10-09-10', 'H16-12-20'] },
  nini:             { label: '任意保険（対人賠償）の内払・一括払', group: 'ALL', timing: 'payment', application: 'option', cases: ['H16-12-20'] },
  rosai_ryoyo:      { label: '労災 療養（補償）給付', group: ryoyoCover, timing: 'tort', social: true, order: 'before', payer: '国（労災）', issues: ['U10'], cases: ['S62-07-10', 'H01-04-11', 'H22-09-13'] },
  rosai_kyugyo:     { label: '労災 休業（補償）給付・傷病（補償）年金', group: kyugyoCover, timing: 'tort', social: true, order: 'before', payer: '国（労災）', issues: ['U1'], cases: ['S62-07-10', 'H01-04-11', 'H22-09-13'] },
  rosai_shogai:     { label: '労災 障害（補償）年金・一時金', group: ippitsuCover, timing: 'tort', social: true, order: 'before', payer: '国（労災）', issues: ['U1'], cases: ['S62-07-10', 'H22-09-13'] },
  rosai_izoku:      { label: '労災 遺族（補償）年金・一時金（受給権者の分だけ）', group: ippitsuCover, timing: 'tort', social: true, order: 'before', payer: '国（労災）', issues: ['U1'], cases: ['S50-10-24', 'H05-03-24', 'H27-03-04'] },
  rosai_sosai:      { label: '労災 葬祭料（葬祭給付）', group: 'funeral', timing: 'tort', social: true, order: 'before', payer: '国（労災）', cases: ['S62-07-10'] },
  rosai_kaigo:      { label: '労災 介護（補償）給付', group: 'care', timing: 'tort', social: true, order: 'before', payer: '国（労災）', cases: ['S62-07-10'] },
  // 障害年金：給付の額のうち第三者の過失割合・減額非対象部分の割合に相当する額を控除（＝減額の前に控除。最判令和8年12月18日）
  pension:          { label: '障害基礎年金・障害厚生年金（支給確定分）', group: NEGATIVE, timing: 'tort', social: true, order: 'after', payer: '国（年金）', cases: ['H05-03-24', 'H11-10-22', 'H22-10-15', 'H27-03-04', 'R08-12-18'] },
  // 遺族年金：減額の前後は U9（初期値は障害年金と同じ扱い）
  pension_izoku:    { label: '遺族基礎年金・遺族厚生年金・共済の遺族年金（支給確定分。受給権者の分だけ）', group: NEGATIVE, timing: 'tort', social: true, order: 'U9', payer: '国・共済（遺族年金）', issues: ['U9'], cases: ['S50-10-24', 'H05-03-24', 'H16-12-20', 'H27-03-04', 'R08-12-18'] },
  kenpo_ryoyo:      { label: '健保・国保 療養の給付・高額療養費等', group: 'medical', timing: 'U6', social: true, order: 'U2', payer: '健康保険者', issues: ['U2', 'U6'], cases: ['H17-06-02'] },
  kenpo_shobyo:     { label: '健保 傷病手当金', group: ['kyugyo', 'negative'], timing: 'U6', social: true, order: 'U2', payer: '健康保険者', issues: ['U2', 'U6'], cases: [] },
  kenpo_maiso:      { label: '健保・国保 埋葬料・葬祭費', group: 'funeral', timing: 'U6', social: true, order: 'U2', payer: '健康保険者', issues: ['U2', 'U6'], cases: ['H17-06-02'] },
  kaigo_hoken:      { label: '介護保険 介護給付', group: 'care', timing: 'U6', social: true, order: 'U2', payer: '市町村（介護保険）', issues: ['U2', 'U6', 'U12'], cases: ['H05-03-24'] },
  social_unspecified: { label: '社会保険給付（費目を限定せず控除。判決の数字の再現用）', group: 'ALL', timing: 'tort', social: true, order: 'before', payer: '社会保険者', cases: ['H22-09-13'] },
  jinsho:           { label: '人身傷害保険金（人傷一括払の分を含む）', group: 'ALL', timing: 'payment', jinsho: true, payer: '人身傷害保険会社', issues: ['U4', 'U5', 'U7'], cases: ['H24-02-20', 'H24-05-29', 'R04-03-24', 'R05-10-16', 'R07-07-04', 'R07-10-30'] },
  jinsho_jibai_recovery: { label: '人傷会社が自賠責から回収した額（被害者の請求額から引かない）', group: 'NONE', recovery: true, issues: ['U8'], cases: ['R04-03-24', 'R05-10-16', 'TK-R07-08-20', 'R08-12-15'] },   // 人傷社が自賠責から回収（被害者の請求額には影響しない）
  non_deductible:   { label: '控除しないもの（見舞金・特別支給金・搭乗者傷害保険金など）', group: null, cases: ['H08-02-23'] },
};

export const DEFAULT_OPTIONS = {
  U1: 'A', U2: 'A', U6: 'A', U9: 'A', U10: 'B',
  application: 'legal',        // 自賠責・任意保険：legal（法定充当）/ principal_plus_interest / principal_waive
  dayCount: 'days_excl',
  attorneyRate: 0,             // 弁護士費用＝最終の元本残額 × 率（0 なら計上しない）
  rounding: 'round',           // 素因減額・過失相殺の端数：round（四捨五入）/ floor（切捨て）
};

// input: { accidentDate, rate, damages:[{item, group, amount}], predisposition, negligence,
//          payments:[{date, type, amount, application?}], jinshoCourtStandard?, endDate }
export function compute(input, options = {}) {
  const opt = { ...DEFAULT_OPTIONS, ...options };
  const log = [];
  const rnd = opt.rounding === 'floor' ? Math.floor : Math.round;   // 減額の端数処理（判決により四捨五入／切捨て）
  const pre = input.predisposition || 0;
  const neg = input.negligence || 0;

  // 1 費目グループごとの損害（素因減額 → 過失相殺）
  const groups = {};
  let damageTotal = 0, afterPre = 0;
  for (const d of input.damages) {
    const a = rnd(d.amount * (1 - pre));
    damageTotal += d.amount; afterPre += a;
    groups[d.group] = groups[d.group] || { court: 0, afterPre: 0 };
    groups[d.group].court += d.amount; groups[d.group].afterPre += a;
  }
  for (const g of Object.values(groups)) g.claim = rnd(g.afterPre * (1 - neg));
  const afterNeg = Object.values(groups).reduce((s, g) => s + g.claim, 0);
  log.push({ step: '損害', damageTotal, afterPredisposition: afterPre, afterNegligence: afterNeg });

  // 2 給付を日付順に台帳処理
  //   遅延損害金は「清算日（事故日または直近の法定充当の弁済日）以後の元本の区間」から計算する。
  //   不法行為時に填補とされる給付は、清算日まで遡って元本を減らす（その部分の未払遅延損害金は発生しない）。
  //   支払日に填補とされる支払は、その日から元本を減らす。
  const pays = input.payments.map((p, i) => ({ ...p, _index: p._index ?? i })).sort((a, b) => parse(a.date) - parse(b.date) || a._index - b._index);
  const rate = input.rate;
  let principal = afterNeg;
  let segments = [{ from: input.accidentDate, principal }];
  let fixedInterest = 0, interestPaid = 0;
  const subrogation = [];
  const jibaiRecoveries = [];
  let arrears = 0;                                // 法定充当で払いきれなかった遅延損害金
  let jinshoPaid = 0, jinshoRange = 0;            // 人傷保険金は複数回の支払を合算して差額説を当てる
  let jinshoExcess = 0;                           // 人傷保険金額を超えて払った額（自賠責の立替払）

  const method = (from) => {
    if (opt.dayCount === 'accident_incl') return from === input.accidentDate ? 'days_incl' : 'days_excl';
    if (opt.dayCount === 'accident_incl_leap') return from === input.accidentDate ? 'leap_incl' : 'leap_excl';
    return opt.dayCount;
  };
  const accruedUntil = (to) => segments.reduce((s, seg, i) => {
    const until = i + 1 < segments.length ? segments[i + 1].from : to;
    return s + interest(seg.principal, rate, seg.from, until, method(seg.from));
  }, 0);
  const reduceRetro = (x) => { principal -= x; segments = segments.map((g) => ({ ...g, principal: g.principal - x })); };
  const reduceAt = (x, date) => { principal -= x; segments.push({ from: date, principal }); };
  // 費目拘束：費目が決まっている給付（社会保険給付）は、その費目の過失相殺後の額から、
  // それまでに同じ費目に充てた給付を引いた残り（room）を超えて控除しない。
  // 費目が決まっていない支払（自賠責・任意保険・人傷）は人損全体に充てるので、元本の残額だけが上限になる。
  // どの費目に充てたことにするかは、最後にまとめて、費目拘束の給付が使った残りに順に割り当てる（図示用）。
  // こうしないと、先に払われた自賠責等が特定の費目を埋めたことになり、後の給付が控除できなくなってしまう。
  for (const g of Object.values(groups)) g.restricted = 0;
  const room = (k) => groups[k].claim - groups[k].restricted;
  const allocations = [];                         // 費目グループごとに、どの支払がいくら引いたか（図示用）
  const takeFromGroup = (group, amount, p) => {
    const cover = typeof group === 'function' ? group(opt) : group;
    if (cover === 'ALL') {
      const used = Math.max(0, Math.min(amount, principal));
      if (used) allocations.push({ group: 'ALL', amount: used, type: p.type, date: p.date, index: p._index });
      return used;
    }
    let left = Math.max(0, Math.min(amount, principal)), used = 0;
    for (const k of [].concat(cover)) {
      if (!groups[k] || left <= 0) continue;
      const u = Math.min(room(k), left);
      if (u <= 0) continue;
      groups[k].restricted += u; left -= u; used += u;
      allocations.push({ group: k, amount: u, type: p.type, date: p.date, index: p._index });
    }
    return used;
  };

  for (let i = 0; i < pays.length; i++) {
    const p = pays[i];
    const b = BENEFITS[p.type];
    if (!b || b.group === null) { log.push({ step: '控除しない', ...p }); continue; }
    if (b.recovery) {                         // 令和4年3月24日・令和5年10月16日判決：被害者の請求額から引かない
      jibaiRecoveries.push(p);
      log.push({ step: '人傷社の自賠責回収（被害者の請求額には影響しない）', ...p });
      continue;
    }

    if (b.jinsho && input.jinshoLimit != null && jinshoPaid + p.amount > input.jinshoLimit) {
      // 令和5年10月16日判決：人傷保険金額を超える支払は自賠責の立替払として全額控除（法定充当）
      const within = Math.max(0, input.jinshoLimit - jinshoPaid);
      const excess = p.amount - within;
      jinshoExcess += excess;
      pays.splice(pays.indexOf(p) + 1, 0,
        ...(within > 0 ? [{ ...p, amount: within, _split: true }] : []),
        { date: p.date, type: 'jibai', amount: excess, application: 'legal', note: '人傷保険金額を超える支払（自賠責の立替払）', _index: p._index, _fromJinsho: true });
      log.push({ step: '人傷保険金額を超える支払を自賠責の立替払として扱う', date: p.date, type: 'jinsho', paid: p.amount, limit: input.jinshoLimit, paidBefore: jinshoPaid, within, excess, overLimit: true });
      continue;
    }
    if (b.jinsho) {                           // 人傷：裁判基準差額説（元本のみ、支払日に填補）
      const base = input.jinshoCourtStandard ?? (input.predispositionClause ? afterPre : damageTotal);
      jinshoPaid += p.amount;
      const range = Math.min(jinshoPaid, Math.max(0, jinshoPaid + afterNeg - base)) - jinshoRange;
      jinshoRange += range;
      const used = takeFromGroup('ALL', Math.min(range, principal), p);
      reduceAt(used, p.date);
      subrogation.push({ payer: '人身傷害保険', type: p.type, date: p.date, amount: used, range, paid: p.amount, index: p._index });
      log.push({ step: '人傷', date: p.date, paid: p.amount, subrogationRange: range, principal });
      continue;
    }

    if (b.social) {
      // order：before＝控除前相殺（減額してから控除）／after＝控除後相殺（控除してから減額）
      //   障害年金は after（最判令和8年12月18日）。U2 は 案A＝控除前相殺、案B＝控除後相殺。
      //   U9（遺族年金）は 案A＝減額の前に控除（控除後相殺。障害年金と同じ扱い）、案B＝減額の後に控除（控除前相殺）
      const ORDER = { U2: { A: 'before', B: 'after' }, U9: { A: 'after', B: 'before' } };
      const order = b.order === 'before' || b.order === 'after' ? b.order : ORDER[b.order][opt[b.order]];
      const timing = b.timing === 'tort' ? 'tort' : (opt[b.timing] === 'B' ? 'payment' : 'tort');
      // 控除後相殺（減額の前に控除）なら、給付額 ×（1 − 素因減額）×（1 − 過失割合）だけ請求権が減る（保険者の代位額も同じ）
      const effective = order === 'after' ? rnd(p.amount * (1 - pre) * (1 - neg)) : p.amount;
      // p.groups：その給付が填補する費目を、給付の種類によらず限るとき（死亡事案で、受給権者の遺族年金を逸失利益の相続分に限るなど）
      const used = takeFromGroup(p.groups || b.group, effective, p);
      if (timing === 'tort') reduceRetro(used); else reduceAt(used, p.date);
      subrogation.push({ payer: b.payer || p.type, type: p.type, date: p.date, amount: used, paid: p.amount, effective, discarded: effective - used, order, timing, index: p._index });
      log.push({ step: '社会保険', date: p.date, type: p.type, amount: p.amount, deducted: used, order, timing, principal });
      continue;
    }

    // 自賠責・任意保険（弁済）
    const app = p.application || opt.application;
    if (app === 'legal') {
      const accrued = accruedUntil(p.date) + arrears;
      const toInt = Math.min(accrued, p.amount);
      interestPaid += toInt;
      arrears = accrued - toInt;               // 足りない分は未払遅延損害金として残る（元本は減らない。重利は付けない）
      const toPrin = takeFromGroup('ALL', p.amount - toInt, p);
      principal -= toPrin;
      segments = [{ from: p.date, principal }];
      log.push({ step: '弁済（法定充当）', date: p.date, type: p.type, amount: p.amount, toInterest: toInt, toPrincipal: toPrin, principal, fromJinsho: !!p._fromJinsho });
    } else if (app === 'principal_plus_interest') {
      const toPrin = takeFromGroup('ALL', p.amount, p);
      fixedInterest += interest(toPrin, rate, input.accidentDate, p.date, method(input.accidentDate));
      reduceAt(toPrin, p.date);
      log.push({ step: '弁済（元本充当＋確定遅延損害金）', date: p.date, type: p.type, amount: p.amount, principal });
    } else { // principal_waive：元本に充当し、充当部分の遅延損害金は免除
      const toPrin = takeFromGroup('ALL', p.amount, p);
      reduceRetro(toPrin);
      log.push({ step: '弁済（元本充当＋免除）', date: p.date, type: p.type, amount: p.amount, principal });
    }
  }

  // 費目を決めない支払を、費目拘束の給付が使った残りに順に割り当てる（図示・表示用。合計は変わらない）
  const free = {};
  for (const [k, g] of Object.entries(groups)) { g.afterNeg = g.claim; free[k] = room(k); }
  const placed = [];
  for (const a of allocations) {
    if (a.group !== 'ALL') { placed.push(a); continue; }
    let left = a.amount;
    for (const k of Object.keys(groups)) {
      if (left <= 0) break;
      const u = Math.min(free[k], left);
      if (u <= 0) continue;
      free[k] -= u; left -= u;
      placed.push({ ...a, group: k, amount: u });
    }
  }
  for (const [k, g] of Object.entries(groups)) g.claim = free[k];   // 費目ごとの残額

  const attorney = opt.attorneyAmount ?? Math.floor(principal * opt.attorneyRate);
  const unpaidInterest = input.endDate ? accruedUntil(input.endDate) + arrears : null;
  const interestStart = segments[segments.length - 1].from;
  return {
    damageTotal, afterPredisposition: afterPre, afterNegligence: afterNeg,
    principal, attorney, interestStart, unpaidInterest, interestArrears: arrears, interestPaid, fixedInterest,
    subrogation, jinsho: jinshoSummary(jinshoPaid, jinshoRange, jibaiRecoveries, input, jinshoExcess), groups, allocations: placed, log,
  };
}

// 人傷社の加害者に対する求償額（U8）
//  B（最判令和8年12月15日）：代位取得した損害賠償請求権は、自賠責から受けた額の限度で消滅する
//            → max(0, 代位額 − 自賠責回収額)
//  A（その事件の原審。参考）：自賠責回収額と代位取得額を合わせても支払額を回収できない限り、回収額を引かない
//            → min(代位額, 支払額 − 自賠責回収額)
function jinshoSummary(paid, range, recoveries, input = {}, excess = 0) {
  if (!paid && !excess) return null;
  const recovered = recoveries.reduce((s, r) => s + r.amount, 0);
  // 人傷会社が自賠責から受けた額のうち保持できる額の目安
  //   ＝ 人傷保険金額を超えて払った額（自賠責保険金の立替払。最判令和5年10月16日、東京高判令和7年8月20日）
  //   ＋ 人傷保険金のうち代位の範囲（裁判基準差額説。最判平成24年2月20日・最判令和4年3月24日）
  //   自賠責の支払基準で支払われるべき額を入れたときは、それが上限。
  //   受けた額がこれを超える分は、自賠責保険会社との関係で法律上の原因を欠く（東京高判令和7年8月20日・原審）。
  let jibaiRetainable = null, jibaiOverRecovered = null;
  if (excess > 0 || recovered > 0) {
    jibaiRetainable = excess + range;
    if (input.jinshoJibaiStandard != null) jibaiRetainable = Math.min(jibaiRetainable, input.jinshoJibaiStandard);
    jibaiOverRecovered = Math.max(0, recovered - jibaiRetainable);
  }
  return {
    paid, excess, subrogationRange: range, jibaiRecovered: recovered, jibaiRetainable, jibaiOverRecovered,
    insurerClaim: { A: Math.max(0, Math.min(range, paid + excess - recovered)), B: Math.max(0, range - recovered) },
  };
}

// 自賠責の保険金額の中での配分（最判平成30年9月27日・最判平成20年2月19日）
//  被害者の自賠法16条1項の請求額を先に満たし、残りを代位した保険者（国・市町村など）に充てる。
//  保険者が複数のときの配分は判例がないため、請求額に比例して按分する（仮定）。
export function allocateJibaiCap({ limit, alreadyPaid = 0, victimClaim, insurerClaims = [] }) {
  let left = Math.max(0, limit - alreadyPaid);
  const victim = Math.min(victimClaim, left);
  left -= victim;
  const total = insurerClaims.reduce((s, c) => s + c.amount, 0);
  const toInsurers = Math.min(left, total);
  let given = 0;
  const insurers = insurerClaims.map((c, i) => {
    const share = i === insurerClaims.length - 1 ? toInsurers - given : Math.floor((toInsurers * c.amount) / (total || 1));
    given += share;
    return { ...c, paid: share };
  });
  return { victim, insurers, unused: left - toInsurers };
}

// 加害者側の支払原資（任意保険の対人賠償の保険金額、加害者の資力など）が、被害者の残額と
// 社会保険者の代位額の合計に足りないときの配分（U3。自賠責以外は判例がない）
//  A：按分（請求額に比例）／ B：被害者優先
// 請求権の額そのものは compute の結果どおりで、この関数は回収の見込みを示すだけ。
export function allocateFund({ fund, victimClaim, insurerClaims = [], mode = 'A' }) {
  if (mode === 'B') {
    const r = allocateJibaiCap({ limit: fund, victimClaim, insurerClaims });
    return { mode, victim: r.victim, insurers: r.insurers, shortfall: Math.max(0, victimClaim + insurerClaims.reduce((s, c) => s + c.amount, 0) - fund) };
  }
  const total = victimClaim + insurerClaims.reduce((s, c) => s + c.amount, 0);
  const pay = Math.min(fund, total);
  const victim = Math.floor((pay * victimClaim) / (total || 1));
  let given = victim;
  const insurers = insurerClaims.map((c, i) => {
    const share = i === insurerClaims.length - 1 ? pay - given : Math.floor((pay * c.amount) / (total || 1));
    given += share;
    return { ...c, paid: share };
  });
  return { mode, victim, insurers, shortfall: total - pay };
}
