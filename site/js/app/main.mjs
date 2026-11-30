// 画面（入力欄・結果・図・JSON の保存と読込み）
// 入力はこのページの変数の中だけで扱う。通信・ブラウザへの保存はしない。
import { BENEFITS, GROUPS } from '../engine/engine.mjs';
import { DATA } from '../data.mjs';
import { emptyState, run, legalRate, jibaiLimitOf, subrogationStart, anonymize, normalize, stateFromExample, COMPARABLE, relevantIssueIds } from './model.mjs';
import { EXAMPLES } from './examples.mjs';
import { esc, yen, waterfall, byGroup, subrogationChart, capChart, timeline, shortLabel, colorOf, swatch, formulaText, orderFlow } from './charts.mjs';

const REPO = 'https://github.com/Ordinarylawyer/hokendaii';
let state = emptyState();

// ---------- 小道具 ----------
const $ = (s, el = document) => el.querySelector(s);
const opt = (value, label, cur) => `<option value="${esc(value)}"${String(cur) === String(value) ? ' selected' : ''}>${esc(label)}</option>`;
const pct = (r) => `${+(r * 100).toFixed(4)}%`;
const issueOf = (id) => DATA.issues.find((u) => u.id === id);
const caseLink = (id) => {
  const c = DATA.cases[id];
  if (!c) return esc(id);
  const label = `${courtPrefix(c.court)}${wareki(c.date)}判決`;
  return c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" title="${esc(c.holding)}">${esc(label)}</a>`
    : `<span title="${esc(c.holding)}">${esc(label)}${c.reporter ? `（${esc(c.reporter)}）` : ''}</span>`;
};
// 裁判所名 → 「最大判」「最判」「東京高判」など
function courtPrefix(court = '') {
  if (court.includes('大法廷')) return '最大判';
  if (court.startsWith('最高裁')) return '最判';
  const m = /^(.+?)(高裁|地裁|簡裁)/.exec(court);
  return m ? `${m[1]}${{ 高裁: '高判', 地裁: '地判', 簡裁: '簡判' }[m[2]]}` : court;
}
function wareki(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return iso || '';
  const [y, m, d] = iso.split('-').map(Number);
  const eras = [['令和', '2019-05-01', 2018], ['平成', '1989-01-08', 1988], ['昭和', '1926-12-25', 1925]];
  for (const [name, start, base] of eras) {
    if (iso >= start) { const n = y - base; return `${name}${n === 1 ? '元' : n}年${m}月${d}日`; }
  }
  return iso;
}
const nextDay = (iso) => { const t = new Date(`${iso}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };

const PAY_GROUPS = [
  ['加害者側の支払', ['jibai', 'nini']],
  ['労災保険', ['rosai_ryoyo', 'rosai_kyugyo', 'rosai_shogai', 'rosai_izoku', 'rosai_sosai', 'rosai_kaigo']],
  ['公的年金', ['pension']],
  ['健康保険・介護保険', ['kenpo_ryoyo', 'kenpo_shobyo', 'kenpo_maiso', 'kaigo_hoken']],
  ['人身傷害保険', ['jinsho', 'jinsho_jibai_recovery']],
  ['その他', ['social_unspecified', 'non_deductible']],
];
// 種類を選んだときに出す説明（HTML。caseLink は下で定義）
const PAY_HINT = {};
function initPayHints() {
  PAY_HINT.jinsho = `人傷会社から払われた額は、人傷一括払で加害者側の分（自賠責の分など）を含めて払われたときも、全額をここに入れます。「人身傷害保険」欄に人傷保険金額を入れておくと、累計がそれを超えた分は自賠責保険金の立替払として全額を控除し、遅延損害金から先に充当します（${caseLink('R05-10-16')}）。保険金額までの分は裁判基準差額説で計算します（${caseLink('H24-02-20')}）。被保険者が亡くなったときの人傷保険金は相続財産に属するので（${caseLink('R07-10-30')}）、相続人ごとに入れるときは相続分で分けた額を入れます。`;
  PAY_HINT.jinsho_jibai_recovery = `人傷会社が支払の後に自賠責から回収した額です。被害者の請求額からは引きません（${caseLink('R04-03-24')}）。人傷会社の加害者への求償額（U8）の計算にだけ使います。`;
  PAY_HINT.pension = `口頭弁論終結時までに支給が確定した分だけを入れます（${caseLink('H05-03-24')}）。遺族年金は受給権者の分だけです（${caseLink('S50-10-24')}）。`;
}
const APPLICATION = {
  legal: '法定充当（遅延損害金 → 元本）',
  principal_plus_interest: '元本に充当し、充当額の事故日から支払日までの遅延損害金を別に請求',
  principal_waive: '元本に充当し、充当額の遅延損害金は請求しない',
};
const DAYCOUNT = {
  days_excl: '日数 ÷ 365（始期を含まない）',
  days_incl: '日数 ÷ 365（始期を含む）',
  years_plus_days_incl: '満年数 ＋ 残り日数 ÷ 365（始期を含む）',
  accident_incl: '事故日からの区間は事故日を含め、支払日からの区間は翌日から',
  accident_incl_leap: '上と同じ数え方で、うるう年の日は 366 で割る',
};

// ---------- 入力欄 ----------
function renderForm() {
  lastRelevant = [...relevantIssueIds(state)].sort().join(',');
  const b = state.basic, o = state.options, rc = state.recovery;
  const auto = legalRate(b.accidentDate);
  const rel = relevantIssueIds(state);
  const issueSelect = (id) => {
    const u = issueOf(id);
    const chosen = u.options[o[id]];
    return `<details class="issue${rel.has(id) ? ' rel' : ''}" data-issue="${id}"${rel.has(id) ? ' open' : ''}>
      <summary><span class="t">${esc(id)} ${esc(u.title)}</span>${u.pending ? ` <em class="badge">判決待ち ${esc(u.judgmentDate)}</em>` : ''}${rel.has(id) ? ' <em class="badge rel">この事例に関係</em>' : ''}
        <span class="cur">案${esc(o[id])}：${esc(chosen)}</span></summary>
      <label>案を選ぶ<select data-path="options.${id}">${Object.entries(u.options).map(([k, v]) => opt(k, `案${k}：${v}${k === u.default ? '（初期値）' : ''}`, o[id])).join('')}</select></label>
      <span class="hint">${esc(u.status)}</span></details>`;
  };
  $('#form').innerHTML = `
  <section class="card">
    <h2>設例・メモ</h2>
    <label>設例を開く<select data-act="example">${opt('', '選んでください', '')}${[['common', 'よくある事例（架空）'], ['pre', '素因減額と過失相殺がある事例（架空）'], ['case', '判例の再現']].map(([g, gl]) => `<optgroup label="${gl}">${EXAMPLES.filter((e) => e.group === g).map((e) => opt(e.id, e.title, '')).join('')}</optgroup>`).join('')}</select></label>
    <label>見出し（メモ。名前等を消した JSON では消えます）<input data-path="meta.title" value="${esc(state.meta.title)}"></label>
    <label>メモ<textarea data-path="meta.memo" rows="2">${esc(state.meta.memo)}</textarea></label>
  </section>

  <section class="card">
    <h2>基本</h2>
    <div class="grid2">
      <label>事故日<input type="date" data-path="basic.accidentDate" value="${esc(b.accidentDate)}" required></label>
      <label>計算の基準日（遅延損害金をここまで計算。空欄可）<input type="date" data-path="basic.endDate" value="${esc(b.endDate)}"></label>
      <label>遅延損害金の利率（%）<input data-path="basic.ratePercent" inputmode="decimal" value="${esc(b.ratePercent)}" placeholder="${auto === null ? '入れてください' : `空欄なら事故日の法定利率 ${pct(auto)}`}" id="rate-input"></label>
      <label>被害者の過失割合（%）<input data-path="basic.negligencePercent" inputmode="decimal" value="${esc(b.negligencePercent)}" placeholder="0"></label>
      <label>素因減額（%）<input data-path="basic.predispositionPercent" inputmode="decimal" value="${esc(b.predispositionPercent)}" placeholder="0"></label>
    </div>
    <p class="hint">法定利率は民法404条（事故日の利率。令和2年3月31日以前の事故は年5%）。相続人ごとの按分はこのアプリの外で行い、相続人ごとに入れてください。</p>
  </section>

  <section class="card">
    <h2>損害（費目ごと・裁判基準）</h2>
    <table class="rows"><thead><tr><th>費目</th><th>内訳のメモ</th><th>金額（円）</th><th></th></tr></thead><tbody>
    ${state.damages.map((d, i) => `<tr>
      <td><select data-path="damages.${i}.group" aria-label="費目">${Object.entries(GROUPS).map(([k, v]) => opt(k, v, d.group)).join('')}</select></td>
      <td><input data-path="damages.${i}.label" value="${esc(d.label)}" aria-label="内訳のメモ"></td>
      <td><input data-path="damages.${i}.amount" inputmode="numeric" class="num" value="${esc(d.amount)}" aria-label="金額"></td>
      <td><button class="x" data-act="delDamage" data-i="${i}" aria-label="この行を消す">×</button></td></tr>`).join('')}
    </tbody></table>
    <button class="btn" data-act="addDamage">＋ 費目を足す</button>
    <p class="hint">弁護士費用は下の「計算方法」で計算します（ここには入れません）。物損は扱いません。</p>
  </section>

  <section class="card">
    <h2>既払金・保険給付</h2>
    ${state.payments.length ? '' : '<p class="hint">まだありません。</p>'}
    ${state.payments.map((p, i) => {
      const b2 = BENEFITS[p.type];
      return `<div class="pay">
      <div class="grid3">
        <label>支払日<input type="date" data-path="payments.${i}.date" value="${esc(p.date)}"></label>
        <label class="wide">${swatch(colorOf(p.type))}種類<select data-path="payments.${i}.type" data-rerender="1">${PAY_GROUPS.map(([g, list]) => `<optgroup label="${esc(g)}">${list.map((k) => opt(k, BENEFITS[k].label, p.type)).join('')}</optgroup>`).join('')}</select></label>
        <label>金額（円）<input data-path="payments.${i}.amount" inputmode="numeric" class="num" value="${esc(p.amount)}"></label>
      </div>
      ${b2?.application ? `<label>充当の方法<select data-path="payments.${i}.application">${opt('', `計算方法の初期値に従う（${APPLICATION[o.application]}）`, p.application)}${Object.entries(APPLICATION).map(([k, v]) => opt(k, v, p.application)).join('')}</select></label>` : ''}
      ${PAY_HINT[p.type] && state.payments.findIndex((q) => q.type === p.type) === i ? `<p class="hint">${PAY_HINT[p.type]}</p>` : ''}
      <div class="row-end"><input data-path="payments.${i}.note" value="${esc(p.note)}" placeholder="メモ" aria-label="メモ"><button class="x" data-act="delPayment" data-i="${i}" aria-label="この支払を消す">×</button></div>
      </div>`;
    }).join('')}
    <button class="btn" data-act="addPayment">＋ 支払・給付を足す</button>
    <p class="hint">将来の年金等は、口頭弁論終結時までに支給が確定した分だけを入れます（最大判平成5年3月24日）。遺族年金は受給権者の分だけです（最判昭和50年10月24日）。</p>
  </section>

  <section class="card">
    <h2>人身傷害保険</h2>
    <div class="grid2">
      <label>人傷の保険金額（超えた支払は自賠責の立替払として扱う。空欄可）<input data-path="basic.jinshoLimit" inputmode="numeric" class="num" value="${esc(b.jinshoLimit)}"></label>
      <label>裁判基準損害額（空欄なら損害額の合計）<input data-path="basic.jinshoCourtStandard" inputmode="numeric" class="num" value="${esc(b.jinshoCourtStandard)}"></label>
      <label>自賠責の支払基準で支払われるべき額（人傷会社が立替払として自賠責から受けられる額の上限。空欄可）<input data-path="basic.jinshoJibaiStandard" inputmode="numeric" class="num" value="${esc(b.jinshoJibaiStandard)}"></label>
    </div>
    <p class="hint">人傷保険金額は、人傷会社が支払った額のうち人傷保険金として扱う上限です。これを超えて払われた分（人傷一括払で自賠責の分を立て替えた分など）は、自賠責保険金の立替払として全額を控除します（${caseLink('R05-10-16')}）。</p>
    <label class="check"><input type="checkbox" data-path="basic.predispositionClause"${b.predispositionClause ? ' checked' : ''}> 約款に素因減額の定めがある（差額説の基準を素因減額後の損害額にする。最判令和7年7月4日）</label>
  </section>

  <section class="card">
    <h2>未解決の論点（案を選ぶ）</h2>
    <p class="hint">入れた事例に関係する論点だけを開いています（閉じている論点も、開けば案を選べます）。</p>
    ${[...COMPARABLE, 'U11'].map(issueSelect).join('')}
    <p class="hint">U3（支払原資が足りないとき）と U8（人傷会社の求償額）は、両案を並べて表示します。U4・U5・U7 の扱いは結果の「論点の一覧」にあります。</p>
  </section>

  <section class="card">
    <h2>計算方法</h2>
    <label>自賠責・任意保険の充当（初期値）<select data-path="options.application" data-rerender="1">${Object.entries(APPLICATION).map(([k, v]) => opt(k, v, o.application)).join('')}</select></label>
    <p class="hint">自賠責・任意保険の支払は、遅延損害金から先に充当するのが原則です（最判平成16年12月20日、民法489条1項）。被害者側が元本だけに充当して請求する例もあります（最判平成22年9月13日の判例解説の分類）。</p>
    <label>遅延損害金の日数の数え方<select data-path="options.dayCount">${Object.entries(DAYCOUNT).map(([k, v]) => opt(k, v, o.dayCount)).join('')}</select></label>
    <label>素因減額・過失相殺の円未満<select data-path="options.rounding">${opt('round', '四捨五入', o.rounding)}${opt('floor', '切り捨て', o.rounding)}</select></label>
    <div class="grid2">
      <label>弁護士費用<select data-path="options.attorneyMode" data-rerender="1">${opt('none', '計上しない', o.attorneyMode)}${opt('rate', '残元本 × 割合', o.attorneyMode)}${opt('amount', '金額を入れる', o.attorneyMode)}</select></label>
      ${o.attorneyMode === 'rate' ? `<label>割合（%）<input data-path="options.attorneyPercent" inputmode="decimal" value="${esc(o.attorneyPercent)}"></label>` : ''}
      ${o.attorneyMode === 'amount' ? `<label>金額（円）<input data-path="options.attorneyAmount" inputmode="numeric" class="num" value="${esc(o.attorneyAmount)}"></label>` : ''}
    </div>
    <p class="hint">弁護士費用の遅延損害金は事故日から発生します（最判昭和58年9月6日）。</p>
  </section>

  <section class="card">
    <h2>回収の見込み（任意）</h2>
    <label>自賠責の保険金額<select data-path="recovery.jibaiKind">${opt('none', '使わない', rc.jibaiKind)}${opt('injury', `傷害 ${yen(DATA.jibaiLimits.injury)}`, rc.jibaiKind)}${opt('death', `死亡 ${yen(DATA.jibaiLimits.death)}`, rc.jibaiKind)}${opt('care1', `介護を要する後遺障害 1級 ${yen(jibaiLimitOf('care1'))}`, rc.jibaiKind)}${opt('care2', `介護を要する後遺障害 2級 ${yen(jibaiLimitOf('care2'))}`, rc.jibaiKind)}${Array.from({ length: 14 }, (_, i) => opt(`grade${i + 1}`, `後遺障害 ${i + 1}級 ${yen(jibaiLimitOf(`grade${i + 1}`))}`, rc.jibaiKind)).join('')}</select></label>
    <div class="grid2">
      <label>保険金額を直接入れる（併合・加重など）<input data-path="recovery.jibaiLimit" inputmode="numeric" class="num" value="${esc(rc.jibaiLimit)}"></label>
      <label>自賠責から支払済みの額（空欄なら既払金から合計）<input data-path="recovery.jibaiAlreadyPaid" inputmode="numeric" class="num" value="${esc(rc.jibaiAlreadyPaid)}"></label>
      <label>加害者側の支払原資（任意保険の保険金額・資力など）<input data-path="recovery.fund" inputmode="numeric" class="num" value="${esc(rc.fund)}"></label>
    </div>
    <p class="hint">自賠責の枠は被害者が優先します（最判平成20年2月19日・最判平成30年9月27日、自賠法16条1項）。保険者が複数のときは代位額に比例して分けています（判例はありません）。支払原資の配分（U3）は判例がないので、按分と被害者優先を並べます。</p>
  </section>`;
}

// ---------- 結果 ----------
// 入力が変わって関係する論点が変わったら、入力欄の論点の開閉を合わせる（変わらないときは利用者の開閉のまま）
let lastRelevant = '';
function syncIssueDetails() {
  const rel = relevantIssueIds(state);
  const key = [...rel].sort().join(',');
  if (key === lastRelevant) return;
  lastRelevant = key;
  for (const d of document.querySelectorAll('details.issue[data-issue]')) {
    const on = rel.has(d.dataset.issue);
    d.open = on;
    d.classList.toggle('rel', on);
    const b = d.querySelector('.badge.rel');
    if (on && !b) d.querySelector('summary .t').insertAdjacentHTML('afterend', ' <em class="badge rel">この事例に関係</em>');
    if (!on && b) b.remove();
  }
}

function renderResult() {
  syncIssueDetails();
  const el = $('#result');
  const v = run(state);
  if (!v.ok) {
    el.innerHTML = `<div class="msg err"><ul>${v.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
    return;
  }
  const r = v.r, input = v.input;
  const unpaid = r.unpaidInterest ?? r.interestArrears;
  const warn = v.warnings.length ? `<div class="msg warn"><ul>${v.warnings.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '';

  // 主文の形の記載
  const segFrom = r.interestStart;
  const excludesStart = (from) => {
    const m = v.opt.dayCount;
    if (from === input.accidentDate) return false;
    return !['days_incl', 'years_plus_days_incl'].includes(m);
  };
  const start = segFrom === input.accidentDate ? segFrom : (excludesStart(segFrom) ? nextDay(segFrom) : segFrom);
  // 基準日を入れたときは、基準日までの遅延損害金を加え、翌日以後の遅延損害金を付ける
  const lump = r.principal + r.attorney + (input.endDate ? unpaid : r.interestArrears) + r.fixedInterest;
  const parts = [];
  if (input.endDate) {
    // 基準日までの遅延損害金は元本の分だけ。弁護士費用は事故日から（最判昭和58年9月6日）
    if (r.principal) parts.push(`うち${yen(r.principal)}に対する${wareki(nextDay(input.endDate))}`);
    if (r.attorney) parts.push(`うち${yen(r.attorney)}に対する${wareki(input.accidentDate)}`);
  } else if (start === input.accidentDate) {
    if (r.principal + r.attorney) parts.push(`うち${yen(r.principal + r.attorney)}に対する${wareki(input.accidentDate)}`);
  } else {
    if (r.principal) parts.push(`うち${yen(r.principal)}に対する${wareki(start)}`);
    if (r.attorney) parts.push(`うち${yen(r.attorney)}に対する${wareki(input.accidentDate)}`);
  }
  const rateText = `年${pct(input.rate).replace('%', '')}パーセント`;
  const shubun = lump <= 0 ? '請求できる額はありません。'
    : `${yen(lump)}${parts.length ? `及び${parts.join('から、')}から${parts.length > 1 ? '各' : ''}支払済みまで${rateText}の割合による金員` : ''}`;
  const shubunNote = [
    input.endDate ? `元本に対する${wareki(input.endDate)}までの遅延損害金 ${yen(unpaid)} を含む。` : '',
    r.interestArrears && !input.endDate ? `充当しきれなかった遅延損害金 ${yen(r.interestArrears)} を含む。` : '',
    r.fixedInterest ? `元本充当額の確定遅延損害金 ${yen(r.fixedInterest)} を含む。` : '',
  ].join('');

  const typesUsed = [...new Set(input.payments.map((p) => p.type))];
  const caseIds = [...new Set(typesUsed.flatMap((t) => BENEFITS[t]?.cases || []))].sort();

  el.innerHTML = `${warn}
  <div class="summary">
    <div><span>損害額</span><b>${yen(r.damageTotal)}</b></div>
    ${r.afterPredisposition !== r.damageTotal ? `<div><span>素因減額後</span><b>${yen(r.afterPredisposition)}</b></div>` : ''}
    <div><span>過失相殺後</span><b>${yen(r.afterNegligence)}</b></div>
    <div><span>残元本</span><b class="big">${yen(r.principal)}</b></div>
    ${r.attorney ? `<div><span>弁護士費用</span><b>${yen(r.attorney)}</b></div>` : ''}
    <div><span>遅延損害金に充当された額</span><b>${yen(r.interestPaid)}</b></div>
    ${r.interestArrears ? `<div><span>充当しきれなかった遅延損害金</span><b>${yen(r.interestArrears)}</b></div>` : ''}
    ${r.fixedInterest ? `<div><span>元本充当額の確定遅延損害金</span><b>${yen(r.fixedInterest)}</b></div>` : ''}
    ${input.endDate ? `<div><span>${esc(wareki(input.endDate))}までの未払遅延損害金</span><b>${yen(unpaid)}</b></div>` : ''}
  </div>
  <p class="shubun"><span>被害者の請求額（主文の形）</span>${esc(shubun)}${shubunNote ? `<span>${esc(shubunNote)}</span>` : ''}</p>
  ${(() => { const fm = formulaText(r, input); return `<p class="formula"><span>残元本の計算（${fm.steps.after.length ? '給付の一部を減額の前に控除' : '減額してから控除'}）</span><code>${esc(fm.text)}</code>${fm.exact ? '' : '<span class="sm">端数処理・費目拘束の頭打ち・遅延損害金への充当のため、式の値と一致しないことがあります（残元本は計算エンジンの値）。</span>'}</p>`; })()}
  <p class="hint">利率 ${pct(input.rate)}・日数の数え方「${esc(DAYCOUNT[v.opt.dayCount])}」。社会保険給付は元本との間で調整し、不法行為の時に填補されたものとして扱います（最判平成22年9月13日・最大判平成27年3月4日）。</p>

  <h3>図</h3>
  <div class="charts">
    <figure><figcaption>1 損害額から残元本まで（控除の順序どおり。「減額前」は過失相殺・素因減額の前に控除する給付）</figcaption>${waterfall(v)}</figure>
    <figure><figcaption>2 費目ごとの埋まり方（費目拘束）</figcaption>${byGroup(v)}</figure>
    ${(() => { const c = subrogationChart(v); return c ? `<figure><figcaption>3 求償（代位）の内訳</figcaption>${c}</figure>` : ''; })()}
    ${(() => { const c = capChart(v); return c ? `<figure><figcaption>4 自賠責の枠・支払原資の配分</figcaption>${c}</figure>` : ''; })()}
    <figure><figcaption>5 元本の残額の推移（点は支払の処理。不法行為時に填補とされる給付は、直近の清算日までさかのぼって元本を減らします）</figcaption>${timeline(v)}</figure>
  </div>

  <h3>支払ごとの処理</h3>
  ${logTable(v)}

  <h3>費目ごと</h3>
  ${groupTable(v)}

  ${subrogationTable(v)}
  ${recoveryTables(v)}
  ${compareTable(v)}

  <h3>論点の一覧（この事例に関係するもの）</h3>
  ${issueList(v)}

  <h3>根拠</h3>
  <ul class="refs">${caseIds.map((id) => `<li>${caseLink(id)}${DATA.cases[id].url ? `（${esc([DATA.cases[id].caseNo, DATA.cases[id].reporter].filter(Boolean).join('・'))}）` : ''}：${esc(DATA.cases[id].holding)}</li>`).join('')}</ul>
  <details><summary>条文</summary><ul class="refs">${DATA.statutes.map((s) => `<li>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.law)}${esc(s.article)}</a>` : `${esc(s.law)}${esc(s.article)}`}：${esc(s.summary)}</li>`).join('')}</ul></details>

  <p class="report noprint"><a class="btn" href="${esc(reportUrl(v))}" target="_blank" rel="noopener noreferrer">この計算の誤りを報告</a>
  <a class="btn light2" href="${REPO}/issues/new?template=proposal.yml" target="_blank" rel="noopener noreferrer">改善を提案</a></p>`;
  // 狭い画面では表を横にスクロールさせる
  for (const t of el.querySelectorAll('table.list')) {
    if (t.parentElement.classList.contains('scroll')) continue;
    const w = document.createElement('div'); w.className = 'scroll';
    t.replaceWith(w); w.appendChild(t);
  }
}

function groupTable(v) {
  const r = v.r, pre = v.input.predisposition, neg = v.input.negligence;
  const rows = Object.entries(r.groups).map(([k, g]) => {
    const used = r.allocations.filter((a) => a.group === k).reduce((s, a) => s + a.amount, 0);
    return { label: GROUPS[k] || k, court: g.court, afterPre: g.afterPre, afterNeg: g.afterNeg, used, left: g.claim };
  });
  const sum = (key) => rows.reduce((s, x) => s + x[key], 0);
  const total = { label: '合計', court: sum('court'), afterPre: sum('afterPre'), afterNeg: sum('afterNeg'), used: sum('used'), left: sum('left') };
  const cells = (x) => `<td class="num">${yen(x.court)}</td>${pre ? `<td class="num">${yen(x.afterPre)}</td>` : ''}<td class="num">${yen(x.afterNeg)}</td><td class="num">${yen(x.used)}</td><td class="num">${yen(x.left)}</td>`;
  return `<table class="list"><thead><tr><th>費目</th><th>損害額</th>${pre ? `<th>素因減額後（${pct(pre)}減）</th>` : ''}<th>過失相殺後（過失${pct(neg)}）</th><th>既払金・給付で引いた額</th><th>残額</th></tr></thead><tbody>
  ${rows.map((x) => `<tr><td>${esc(x.label)}</td>${cells(x)}</tr>`).join('')}
  <tr class="total"><th>合計</th>${cells(total)}</tr></tbody></table>
  <p class="hint">費目拘束のある給付（労災・年金・健保・介護保険）は、その費目の過失相殺後の額が上限です。自賠責・任意保険・人傷のように費目を決めない支払は、表示のため、残りの費目に順に割り当てています。</p>`;
}

function logTable(v) {
  const r = v.r;
  const rows = r.log.filter((l) => l.step !== '損害').map((l) => {
    const type = l.type || (l.step === '人傷' ? 'jinsho' : '');
    const sub = r.subrogation.find((s) => s.date === l.date && s.type === type && (l.deducted === undefined || s.amount === l.deducted));
    let amount = l.amount ?? l.paid ?? l.excess ?? '';
    let toInt = l.toInterest ?? '';
    let toPrin = l.toPrincipal ?? l.deducted ?? (l.step === '人傷' ? sub?.amount : '') ?? '';
    if (l.step.startsWith('弁済（元本')) toPrin = l.amount;
    let note = '';
    if (l.order) note += l.order === 'after' ? '控除後相殺。' : '控除前相殺。';
    if (l.timing) note += l.timing === 'tort' ? '不法行為時に填補。' : '支払時に填補。';
    if (sub?.discarded) note += `費目拘束で ${yen(sub.discarded)} は控除しない。`;
    if (l.step === '人傷') note += `代位の範囲 ${yen(l.subrogationRange)}。`;
    let cases = (BENEFITS[type]?.cases || []).slice(0, 3).map(caseLink).join(' ');
    let label = type ? shortLabel(type) : '';
    if (l.overLimit) {
      label = '人傷（保険金額を超える分）';
      note = `人傷保険金額 ${yen(l.limit)}（それまでの支払 ${yen(l.paidBefore)}）を超える ${yen(l.excess)} は、自賠責保険金の立替払として全額を控除する（次の行で法定充当）。${l.within ? `保険金額内の ${yen(l.within)} は人傷保険金として次の行で差額説により処理する。` : ''}`;
      cases = caseLink('R05-10-16');
      toPrin = '';
    }
    if (l.fromJinsho) { label = '自賠責（人傷会社の立替払）'; cases = `${caseLink('R05-10-16')} ${caseLink('H16-12-20')}`; }
    return `<tr><td>${esc(l.date || '')}</td><td>${type ? swatch(colorOf(type)) : ''}${esc(label)}<div class="sm">${esc(l.step)}</div></td>
      <td class="num">${amount === '' ? '' : yen(amount)}</td><td class="num">${toInt === '' ? '' : yen(toInt)}</td><td class="num">${toPrin === '' || toPrin === undefined ? '' : yen(toPrin)}</td>
      <td class="num">${Number.isFinite(l.principal) ? yen(l.principal) : ''}</td><td class="sm">${esc(note)} ${cases}</td></tr>`;
  });
  return `<div class="scroll"><table class="list"><thead><tr><th>日付</th><th>種類・処理</th><th>支払額</th><th>遅延損害金へ</th><th>元本から</th><th>残元本</th><th>備考・根拠</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

function subrogationTable(v) {
  const r = v.r;
  const list = r.subrogation.filter((s) => s.type !== 'jinsho');
  const u11 = state.options.U11;
  let html = '';
  if (list.length) {
    html += `<h3>社会保険者の代位（求償）</h3><div class="scroll"><table class="list"><thead><tr><th>給付</th><th>支払日</th><th>給付額</th><th>代位取得額</th><th>控除されない額</th><th>遅延損害金の起算日（U11 案${esc(u11)}）</th></tr></thead><tbody>
    ${list.map((s) => `<tr><td>${esc(shortLabel(s.type))}（${esc(s.payer)}）</td><td>${esc(s.date)}</td><td class="num">${yen(s.paid)}</td><td class="num">${yen(s.amount)}</td><td class="num">${yen(s.paid - s.amount)}</td><td>${esc(subrogationStart(u11, s.date, v.input.accidentDate))}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="hint">代位取得額は、給付の価額の限度で、被害者の損害賠償請求権（費目拘束の範囲）を超えない額です（労災保険法12条の4、健康保険法57条、介護保険法21条など）。</p>`;
  }
  if (r.jinsho) {
    const j = r.jinsho, u8 = issueOf('U8');
    html += `<h3>人身傷害保険会社の代位（求償）</h3><table class="list"><tbody>
      <tr><th>支払った人傷保険金（人傷保険金額の範囲）</th><td class="num">${yen(j.paid)}</td></tr>
      <tr><th>代位の範囲（裁判基準差額説）</th><td class="num">${yen(j.subrogationRange)}</td></tr>
      ${j.excess ? `<tr><th>人傷保険金額を超えて払った額（自賠責保険金の立替払）</th><td class="num">${yen(j.excess)}</td></tr>` : ''}
      ${j.jibaiRetainable != null ? `<tr><th>人傷会社が自賠責から受けた額のうち保持できる額の目安（立替払の額 ＋ 代位の範囲${v.input.jinshoJibaiStandard != null ? '。自賠責基準の額が上限' : ''}）</th><td class="num">${yen(j.jibaiRetainable)}</td></tr>` : ''}
      <tr><th>人傷会社が自賠責から回収した額</th><td class="num">${yen(j.jibaiRecovered)}</td></tr>
      ${j.jibaiOverRecovered ? `<tr><th>目安を超えて回収した額（自賠責保険会社との関係で法律上の原因を欠く額の目安）</th><td class="num">${yen(j.jibaiOverRecovered)}</td></tr>` : ''}
      <tr><th>加害者への求償額 案A（${esc(u8.options.A)}）</th><td class="num">${yen(j.insurerClaim.A)}</td></tr>
      <tr><th>加害者への求償額 案B（${esc(u8.options.B)}）</th><td class="num">${yen(j.insurerClaim.B)}</td></tr>
    </tbody></table>
    ${j.jibaiRetainable != null ? `<p class="hint">人傷保険金額を超えて払った分は自賠責保険金の立替払の性質を有し、人傷会社はこれを払ったことで被害者側の自賠法16条の請求権に代位するので、自賠責から受けた額のうち立替払の額に相当する部分には法律上の原因があり、それを超える分は自賠責保険会社に対する不当利得になるとされた例があります（${caseLink('TK-R07-08-20')}。人傷保険金の 5000万円は全額が被害者の過失分に充てられ代位の範囲がなかった事案）。目安は、これに人傷保険金の代位の範囲（${caseLink('H24-02-20')}・${caseLink('R04-03-24')}）を足した額としています。同判決は、立替払の分は加害者が損益相殺の抗弁として主張立証すべき事柄であるとも述べています。この目安は被害者の請求額と U8 の計算には使いません。</p>` : ''}
    <p class="hint">U8：${esc(u8.status)}（${esc(u8.caseNo)}、判決予定 ${esc(u8.judgmentDate)}）。代位の範囲は、人傷保険金と被害者の請求額の合計が裁判基準損害額を超える額です（最判平成24年2月20日・最判平成24年5月29日）。</p>`;
  }
  return html;
}

function recoveryTables(v) {
  let html = '';
  if (v.jibai) {
    const j = v.jibai;
    html += `<h3>自賠責の枠の配分（被害者優先）</h3><table class="list"><tbody>
      <tr><th>保険金額</th><td class="num">${yen(j.limit)}</td></tr>
      <tr><th>支払済み${j.alreadyPaidAuto ? '（既払金から合計）' : ''}</th><td class="num">${yen(j.alreadyPaid)}</td></tr>
      <tr><th>被害者（残元本＋弁護士費用）</th><td class="num">${yen(j.victim)}</td></tr>
      ${j.insurers.map((x) => `<tr><th>${esc(x.payer)}</th><td class="num">${yen(x.paid)}</td></tr>`).join('')}
      <tr><th>残り</th><td class="num">${yen(j.unused)}</td></tr></tbody></table>`;
  }
  if (v.fund) {
    const f = v.fund;
    html += `<h3>支払原資が足りないときの配分（U3・両案）</h3><table class="list"><thead><tr><th></th><th>案A 按分</th><th>案B 被害者優先</th></tr></thead><tbody>
      <tr><th>被害者</th><td class="num">${yen(f.A.victim)}</td><td class="num">${yen(f.B.victim)}</td></tr>
      ${f.A.insurers.map((x, i) => `<tr><th>${esc(x.payer)}</th><td class="num">${yen(x.paid)}</td><td class="num">${yen(f.B.insurers[i].paid)}</td></tr>`).join('')}
      <tr><th>足りない額</th><td class="num">${yen(f.A.shortfall)}</td><td class="num">${yen(f.B.shortfall)}</td></tr></tbody></table>
      <p class="hint">${esc(issueOf('U3').status)}</p>`;
  }
  return html;
}

function compareTable(v) {
  if (!v.compare.length) return '';
  return `<h3>未解決の論点の案ごとの結果</h3><div class="scroll"><table class="list"><thead><tr><th>論点</th><th>案</th><th>残元本</th><th>遅延損害金</th><th>請求額（弁護士費用を含む）</th></tr></thead><tbody>
  ${v.compare.map((c) => c.results.map((x, i) => `<tr class="${x.option === c.selected ? 'sel' : ''}">${i === 0 ? `<td rowspan="${c.results.length}">${esc(c.id)} ${esc(c.title)}${c.pending ? ' <em class="badge">判決待ち</em>' : ''}</td>` : ''}
    <td>案${esc(x.option)}：${esc(x.label)}${x.option === c.selected ? '（選択中）' : ''}</td><td class="num">${yen(x.principal)}</td><td class="num">${yen(x.interest)}</td><td class="num">${yen(x.total)}</td></tr>`).join('')).join('')}
  </tbody></table></div>
  ${v.compare.filter((c) => ['U2', 'U9'].includes(c.id)).map((c) => `<figure><figcaption>${esc(c.id)} ${esc(c.title)}：控除の順序の比較</figcaption>${orderFlow(c.results.map((x) => ({ option: x.option, label: x.label, r: x.r, selected: x.option === c.selected })), v.input)}</figure>`).join('')}
  <p class="hint">ほかの論点は選んだ案のまま、その論点だけを切り替えた結果です。遅延損害金は、基準日を入れたときは基準日までの未払分、入れないときは充当しきれなかった額と確定遅延損害金です。</p>`;
}

function issueList(v) {
  const how = {
    U3: '両案を並べる（回収の見込み）',
    U4: '総額で比較（案A）だけ計算する',
    U5: '人傷保険金は実際の支払額を入れる（賠償先行のときの額の算定はアプリ外）',
    U7: '人傷の代位額は社会保険給付を考えずに計算し、元本の残額を上限とする。約款の控除条項による調整はアプリ外',
    U8: '両案を並べる',
  };
  const row = (u) => {
    const sel = state.options[u.id];
    const h = how[u.id] || (sel ? `案${sel}：${u.options[sel]}` : '');
    return `<tr><td>${esc(u.id)} ${esc(u.title)}${u.pending ? `<div><em class="badge">判決待ち ${esc(u.judgmentDate)}（${esc(u.caseNo)}）</em></div>` : ''}</td><td>${esc(h)}</td><td class="sm">${esc(u.status)}</td></tr>`;
  };
  const table = (list) => `<table class="list issues"><thead><tr><th>論点</th><th>このアプリの扱い</th><th>状況</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>`;
  const rel = DATA.issues.filter((u) => v.relevant.has(u.id));
  const other = DATA.issues.filter((u) => !v.relevant.has(u.id));
  return `${rel.length ? table(rel) : '<p class="hint">この事例に関係する未解決の論点はありません。</p>'}
  ${other.length ? `<details class="others"><summary>この事例に関係しない論点（${other.length}件）</summary>${table(other)}</details>` : ''}
  <p class="hint">判決待ちの事件：${DATA.pending.map((p) => `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.caseNo)}</a>（${esc(p.date)}）`).join('、')}（最高裁判所「開廷期日情報」）。データの時点：${esc(DATA.asOf)}。</p>`;
}

function reportUrl(v) {
  const o = state.options;
  const target = [
    `種類：${[...new Set(v.input.payments.map((p) => shortLabel(p.type)))].join('・') || 'なし'}`,
    `費目：${[...new Set(v.input.damages.map((d) => GROUPS[d.group]))].join('・')}`,
    `過失相殺：${v.input.negligence ? 'あり' : 'なし'}／素因減額：${v.input.predisposition ? 'あり' : 'なし'}`,
    `選んだ案：${COMPARABLE.map((id) => `${id}=${o[id]}`).join(' ')} U11=${o.U11}`,
    `充当：${o.application}／日数：${o.dayCount}／端数：${o.rounding}`,
  ].join('\n');
  return `${REPO}/issues/new?template=report.yml&target=${encodeURIComponent(target)}`;
}

// ---------- 入力の反映 ----------
function setPath(path, value) {
  const keys = path.split('.');
  let o = state;
  for (const k of keys.slice(0, -1)) o = o[k];
  o[keys[keys.length - 1]] = value;
}
let timer = 0;
const recompute = () => { clearTimeout(timer); timer = setTimeout(renderResult, 120); };

function onInput(e) {
  const el = e.target;
  const path = el.dataset.path;
  if (!path) return;
  setPath(path, el.type === 'checkbox' ? el.checked : el.value);
  if (path.startsWith('options.U')) {
    const d = el.closest('details.issue');
    const cur = d && d.querySelector('.cur');
    if (cur) cur.textContent = `案${el.value}：${issueOf(path.slice(8)).options[el.value]}`;
  }
  if (path === 'basic.accidentDate') {
    const auto = legalRate(el.value);
    const ri = $('#rate-input');
    if (ri) ri.placeholder = auto === null ? '入れてください' : `空欄なら事故日の法定利率 ${pct(auto)}`;
  }
  if (e.type === 'change' && el.dataset.rerender) renderForm();
  recompute();
}

function download(name, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const stamp = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');

function onClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.tagName === 'SELECT') return;
  const act = btn.dataset.act, i = +btn.dataset.i;
  if (act === 'addDamage') state.damages.push({ group: 'other', label: '', amount: '' });
  else if (act === 'delDamage') state.damages.splice(i, 1);
  else if (act === 'addPayment') state.payments.push({ date: '', type: 'jibai', amount: '', application: '', note: '' });
  else if (act === 'delPayment') state.payments.splice(i, 1);
  else if (act === 'save') return download(`hokendaii-${stamp()}.json`, state);
  else if (act === 'saveAnon') return download(`hokendaii-anon-${stamp()}.json`, anonymize(state));
  else if (act === 'load') return $('#loadfile').click();
  else if (act === 'print') return window.print();
  else if (act === 'clear') { if (!window.confirm('入力をすべて消しますか。')) return; state = emptyState(); }
  else return;
  renderForm(); renderResult();
}

function onChangeSelectAct(e) {
  const el = e.target;
  if (el.dataset.act === 'example' && el.value) {
    const ex = EXAMPLES.find((x) => x.id === el.value);
    state = stateFromExample(ex);
    if (ex.note) state.meta.memo = ex.note;
    renderForm(); renderResult();
  }
}

function onLoadFile(e) {
  const f = e.target.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    try { state = normalize(JSON.parse(String(reader.result))); renderForm(); renderResult(); }
    catch (err) { window.alert(`読み込めませんでした：${err.message}`); }
    e.target.value = '';
  };
  reader.readAsText(f);
}

document.addEventListener('DOMContentLoaded', () => {
  initPayHints();
  const form = $('#form');
  form.addEventListener('input', onInput);
  form.addEventListener('change', (e) => { if (e.target.dataset.act) onChangeSelectAct(e); else onInput(e); });
  document.addEventListener('click', onClick);
  $('#loadfile').addEventListener('change', onLoadFile);
  renderForm(); renderResult();
});
