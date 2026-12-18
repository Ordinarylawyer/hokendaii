// 画面（入力欄・結果・図・JSON の保存と読込み）
// 入力はこのページの変数の中だけで扱う。通信・ブラウザへの保存はしない。
import { BENEFITS, GROUPS } from '../engine/engine.mjs';
import { DATA } from '../data.mjs';
import { shubunText, plaintiffClaims, emptyState, run, legalRate, jibaiLimitOf, subrogationStart, anonymize, normalize, stateFromExample, COMPARABLE, relevantIssueIds, rateOf, ROW_SHAPES, mergedOf, num } from './model.mjs';
import { computeDetail, visitDays, MAX, SHARED, VEHICLE_TYPES, LIABILITY_BASES, SOLATIUM_KINDS, TRANSPORT_METHODS, CARE_PAST_UNITS, CARE_FUTURE_UNITS, LIFE_BASES, LIFE_TABLE_PICKS, LIFE_ROUNDINGS, AKAI, akaiSrc, akaiInjury, akaiSequela, akaiLossEnd, LOSS_RATES, lossRateOf, gradeFromSequelae, GRADE_CODES, gradeLabel, adoptedGrade, sequelaCode, WAGE_BASES, WAGE_PICKS, WAGE_SEXES, wageAgeLabel, wageCensus } from './detail.mjs';
import { buildWrites, SIDES, SHEETS, READ_SHEETS, checkTemplate } from './kyotsu.mjs';
import { propertyShubunText } from './model.mjs';
import { readSouzokufig, decedentCandidates, heirsFromSouzokufig, shareCheck, parseShare, shareText, HEIR_MAX, RELATIONS, deathActive, hasOwnSolatium } from './heirs.mjs';
import { TOTAL_LOSS_MODES, PROP_FREE_ROWS, PROP_PAID_ROWS, defaultCover, insuranceText, propertyOf, propertyInUse, PROP_KINDS } from './property.mjs';
import { readKyotsu, applyWrites } from './kyotsu-read.mjs';
import { loadTemplate, saveTemplate, forgetTemplate, templateStoreAvailable } from './store.mjs';
import { fillWorkbook, buildWorkbook, readSheets } from './xlsx.mjs';
import { buildListSheets } from './sheet.mjs';
import { listHtml } from './listview.mjs';
import { EXAMPLES } from './examples.mjs';
import { pct, wareki, nextDay } from './format.mjs';
import { parseJpDate, parseJpMonth, jpDate, jpMonth } from './jpdate.mjs';
import { propertyWaterfall, propertyInsuranceChart, esc, yen, waterfall, byGroup, subrogationChart, capChart, timeline, shortLabel, colorOf, swatch, formulaText, orderFlow } from './charts.mjs';

const REPO = 'https://github.com/Ordinarylawyer/hokendaii';
let state = emptyState();

// ---------- 小道具 ----------
const $ = (s, el = document) => el.querySelector(s);
const opt = (value, label, cur) => `<option value="${esc(value)}"${String(cur) === String(value) ? ' selected' : ''}>${esc(label)}</option>`;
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

const PAY_GROUPS = [
  ['加害者側の支払', ['jibai', 'nini']],
  ['労災保険', ['rosai_ryoyo', 'rosai_kyugyo', 'rosai_shogai', 'rosai_izoku', 'rosai_sosai', 'rosai_kaigo']],
  ['公的年金', ['pension', 'pension_izoku']],
  ['健康保険・介護保険', ['kenpo_ryoyo', 'kenpo_shobyo', 'kenpo_maiso', 'kaigo_hoken']],
  ['人身傷害保険', ['jinsho', 'jinsho_jibai_recovery']],
  ['その他', ['social_unspecified', 'non_deductible']],
];
// 種類を選んだときに出す説明（HTML。caseLink は下で定義）
const PAY_HINT = {};
function initPayHints() {
  PAY_HINT.jinsho = `人傷会社から払われた額は、人傷一括払で加害者側の分（自賠責の分など）を含めて払われたときも、全額をここに入れます。「人身傷害保険」欄に人傷保険金額を入れておくと、累計がそれを超えた分は自賠責保険金の立替払として全額を控除し、遅延損害金から先に充当します（${caseLink('R05-10-16')}）。保険金額までの分は裁判基準差額説で計算します（${caseLink('H24-02-20')}）。被保険者が亡くなったときの人傷保険金は相続財産に属するので（${caseLink('R07-10-30')}）、相続人ごとに入れるときは相続分で分けた額を入れます。`;
  PAY_HINT.jinsho_jibai_recovery = `人傷会社が支払の後に自賠責から回収した額です。被害者の請求額からは引きません（${caseLink('R04-03-24')}）。人傷会社の加害者への求償額の計算にだけ使い、人傷会社が代位取得した請求権の額から引きます（${caseLink('R08-12-15')}）。`;
  PAY_HINT.pension = `口頭弁論終結時までに支給が確定した分だけを入れます（${caseLink('H05-03-24')}）。過失相殺・素因減額があるときは、給付の額のうち第三者の過失割合・素因減額をしない部分の割合に相当する額を控除します（減額の前に控除するのと同じ。${caseLink('R08-12-18')}）。`;
  PAY_HINT.pension_izoku = `口頭弁論終結時までに支給が確定した分を、受給権者の分だけ入れます（${caseLink('H05-03-24')}・${caseLink('S50-10-24')}）。死亡事案では、受取人に受給権者を選ぶと、その人の分からだけ控除します。過失相殺・素因減額との前後は U9 で、初期値は障害年金についての${caseLink('R08-12-18')}と同じ扱い（減額の前に控除）です。`;
}
const APPLICATION = {
  legal: '法定充当（遅延損害金 → 元本）',
  principal_plus_interest: '元本に充当し、充当額の事故日から支払日までの遅延損害金を別に請求',
  principal_waive: '元本に充当し、充当額の遅延損害金は請求しない',
};
// 自賠責の選択肢には、どれが判例（最判平成16年12月20日）の充当方法かを書く
const APPLICATION_JIBAI = {
  legal: '法定充当（遅延損害金 → 元本）＝判例（最判平成16年12月20日）の充当方法',
  principal_plus_interest: `${APPLICATION.principal_plus_interest}（判例とは異なる）`,
  principal_waive: `${APPLICATION.principal_waive}（判例とは異なる。共通書式での実務の扱い）`,
};
const DAYCOUNT = {
  days_excl: '日数 ÷ 365（始期を含まない）',
  days_incl: '日数 ÷ 365（始期を含む）',
  years_plus_days_incl: '満年数 ＋ 残り日数 ÷ 365（始期を含む）',
  accident_incl: '事故日からの区間は事故日を含め、支払日からの区間は翌日から',
  accident_incl_leap: '上と同じ数え方で、うるう年の日は 366 で割る',
};

// ---------- 入力欄（画面を分ける） ----------
// 画面は 2 つ：計算（これまでの画面）と、共通書式（裁判所公表）に沿った詳しい入力・書き出し
const SCREENS = [['main', '計算'], ['kyotsu', '共通書式に沿った入力・書き出し']];
let screen = 'main';

const getPath = (path) => path.split('.').reduce((o, k) => (o === null || o === undefined ? o : o[k]), state);
const inp = (path, attrs = '') => `<input data-path="${path}" value="${esc(getPath(path) ?? '')}"${attrs}>`;
// 日付は元号でも西暦でも入れられる文字の欄（令和7年4月1日・R7.4.1・2025-04-01）。値は 'YYYY-MM-DD' で持つ
const DATE_PH = 'R7.4.1／2025-04-01';
const dateIn = (path, attrs = '') => `<input data-path="${path}" data-date="1" class="jdate" value="${esc(jpDate(getPath(path) ?? ''))}" placeholder="${DATE_PH}" autocomplete="off"${attrs}>`;
const monthIn = (path, attrs = '') => `<input data-path="${path}" data-month="1" class="jdate" value="${esc(jpMonth(getPath(path) ?? ''))}" placeholder="R7.4／2025-04" autocomplete="off"${attrs}>`;
const numIn = (path, label, extra = '') => inp(path, ` inputmode="numeric" class="num" aria-label="${esc(label)}"${extra}`);
const sel = (path, options, label, extra = '') => {
  const cur = getPath(path) ?? '';
  return `<select data-path="${path}" aria-label="${esc(label)}"${extra}>${options.map((o) => (Array.isArray(o) ? opt(o[0], o[1], cur) : opt(o, o || '—', cur))).join('')}</select>`;
};
const calc = (key) => `<output class="calc" data-calc="${esc(key)}"></output>`;

// 行の表（共通書式の行に対応する入力）
//   cols: [{ key, label, type: text|num|date|month|select|check|calc, options, list, calc: (i) => key, ph（文字か (row, i) => 文字）, rerender,
//            off: (row) => true のとき入力できなくする（グレーアウト）, offPh: そのときの表示 }]
function rowsTable(list, cols, { max, add }) {
  const rows = getPath(list);
  const cell = (c, i) => {
    const path = `${list}.${i}.${c.key}`;
    const off = c.off && c.off(rows[i]);
    const phv = typeof c.ph === 'function' ? c.ph(rows[i], i) : c.ph;
    const ph = off && c.offPh ? ` placeholder="${esc(c.offPh)}"` : phv ? ` placeholder="${esc(phv)}"` : '';
    const ex = `${off ? ' disabled' : ''}${c.rerender ? ' data-rerender="1"' : ''}`;
    if (c.type === 'num') return numIn(path, c.label, ph + ex);
    if (c.type === 'date') return dateIn(path, ` aria-label="${esc(c.label)}"${ex}`);
    if (c.type === 'month') return monthIn(path, ` aria-label="${esc(c.label)}"${ex}`);
    if (c.type === 'select') return sel(path, c.options, c.label, ex);
    if (c.type === 'check') return `<label class="check inline"><input type="checkbox" data-path="${path}"${getPath(path) ? ' checked' : ''}${ex}> ${esc(c.text || '')}</label>`;
    if (c.type === 'calc') return calc(c.calc(i));
    if (off) return `<input value="" aria-label="${esc(c.label)}"${ph} disabled>`;
    return inp(path, ` aria-label="${esc(c.label)}"${c.list ? ` list="${c.list}"` : ''}${ph}${ex}`);
  };
  return `<div class="scroll"><table class="rows grid"><thead><tr>${cols.map((c) => `<th>${esc(c.label)}</th>`).join('')}<th></th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr>${cols.map((c) => `<td class="${c.type === 'num' || c.type === 'calc' ? 'n' : ''}${c.w ? ` w${c.w}` : ''}">${cell(c, i)}</td>`).join('')}<td><button class="x" data-act="delRow" data-list="${list}" data-i="${i}" aria-label="この行を消す">×</button></td></tr>`).join('')}
  </tbody></table></div>
  ${add === null ? '' : rows.length < max ? `<button class="btn small" data-act="addRow" data-list="${list}">＋ ${esc(add)}</button>` : `<p class="hint">共通書式の行数（${max} 行）までです。</p>`}`;
}

// 医療機関の候補：治療経過・治療費・通院交通費に一度入れた医療機関を、どの医療機関の欄でも選べるようにする
const HOSP_PATH = /^(case\.treatments\.\d+\.name|detail\.(bills|transport)\.\d+\.hospital)$/;
const hospNames = () => [...new Set([
  ...state.case.treatments.map((t) => t.name), ...state.detail.bills.map((x) => x.hospital), ...(state.detail.transport || []).map((x) => x.hospital),
].map((h) => String(h ?? '').trim()).filter(Boolean))];
const hospOptions = () => hospNames().map((h) => `<option value="${esc(h)}">`).join('');
const refreshHosp = () => { const dl = $('#hosp-list'); if (dl) dl.innerHTML = hospOptions(); };

function renderForm() {
  lastRelevant = [...relevantIssueIds(state)].sort().join(',');
  document.querySelector('.layout').classList.toggle('wide', screen === 'kyotsu');
  const nav = `<nav class="tabs" role="tablist" aria-label="画面">${SCREENS.map(([k, l]) => `<button type="button" role="tab" data-act="screen" data-screen="${k}" aria-selected="${k === screen}">${esc(l)}</button>`).join('')}</nav>`;
  const body = screen === 'main'
    ? secExample() + secBasic() + secDamages() + secDeath() + secPropertySimple() + secPayments() + secJinsho() + secIssues() + secMethod() + secRecovery() + secListMain()
    : secKyotsuTop() + secCase() + secBills() + secDetailDamages() + secProperty() + secKyotsu();
  $('#form').innerHTML = nav + body + `<datalist id="hosp-list">${hospOptions()}</datalist>`;
  updateCalc();
}

function secExample() {
  return `<section class="card">
    <h2>設例・メモ</h2>
    <label>設例を開く<select data-act="example">${opt('', '選んでください', '')}${[['common', 'よくある事例（架空）'], ['pre', '素因減額と過失相殺がある事例（架空）'], ['kyotsu', '共通書式に沿って入力する事例（架空）'], ['property', '物損・人損と物損の事例（架空）'], ['case', '判例の再現']].map(([g, gl]) => `<optgroup label="${gl}">${EXAMPLES.filter((e) => e.group === g).map((e) => opt(e.id, e.title, '')).join('')}</optgroup>`).join('')}</select></label>
    <label>見出し（メモ。名前等を消した JSON では消えます）<input data-path="meta.title" value="${esc(state.meta.title)}"></label>
    <label>メモ<textarea data-path="meta.memo" rows="2">${esc(state.meta.memo)}</textarea></label>
    <p class="hint">損害を共通書式（裁判所公表）の項目どおりに入れるとき、共通書式の Excel に書き出すときは、上の「共通書式に沿った入力・書き出し」の画面を使います。</p>
  </section>`;
}

function secBasic() {
  const b = state.basic;
  const auto = legalRate(b.accidentDate);
  return `<section class="card">
    <h2>基本</h2>
    <div class="grid2">
      <label>事故日時<span class="inl dt">${dateIn(`basic.accidentDate`, ` required aria-label="事故日"`)}<input type="time" data-path="case.time" value="${esc(state.case.time)}" aria-label="事故の時刻（空欄可）"></span></label>
      <label>計算の基準日（遅延損害金をここまで計算。空欄可）${dateIn(`basic.endDate`, ``)}</label>
      <label>遅延損害金の利率（%）<input data-path="basic.ratePercent" inputmode="decimal" value="${esc(b.ratePercent)}" placeholder="${auto === null ? '入れてください' : `空欄なら事故日の法定利率 ${pct(auto)}`}" id="rate-input"></label>
      <label>被害者の過失割合（%）<input data-path="basic.negligencePercent" inputmode="decimal" value="${esc(b.negligencePercent)}" placeholder="0"></label>
      <label>素因減額（%）<input data-path="basic.predispositionPercent" inputmode="decimal" value="${esc(b.predispositionPercent)}" placeholder="0"></label>
    </div>
    <p class="hint">法定利率は民法404条（事故日の利率。令和2年3月31日以前の事故は年5%）。逸失利益のライプニッツ係数もこの利率で計算します。死亡事案で相続人ごとに計算するときは、下の「死亡事案（相続人ごとに計算する）」を使います。</p>
  </section>`;
}

function secCase() {
  const k = state.case;
  return `<section class="card" id="k-case">
    <h2>事件・当事者</h2>
    <div class="grid2">
      <label>事件番号<input data-path="case.caseNo" value="${esc(k.caseNo)}" placeholder="令和●年(ワ)第●●●●号"></label>
      <label>最終更新者<input data-path="case.author" value="${esc(k.author)}"></label>
      <label>原告<input data-path="case.plaintiff" value="${esc(k.plaintiff)}"></label>
      <label>被告<input data-path="case.defendant" value="${esc(k.defendant)}"></label>
    </div>
  </section>
  <section class="card">
    <h2>事故の発生</h2>
    <div class="grid2">
      <label>日時<span class="inl dt">${dateIn(`basic.accidentDate`, ` aria-label="事故日"`)}<input type="time" data-path="case.time" value="${esc(k.time)}" aria-label="事故の時刻"></span></label>
      <label>証拠<input data-path="case.evidence" value="${esc(k.evidence)}" placeholder="甲1"></label>
    </div>
    <label>場所<input data-path="case.place" value="${esc(k.place)}"></label>
    <label>現場の状況<input data-path="case.scene" value="${esc(k.scene)}"></label>
    <p class="hint">関係車両等（原告側・被告側の順）</p>
    ${rowsTable('case.vehicles', [
      { key: 'side', label: '当事者', w: 6 }, { key: 'type', label: '車種', type: 'select', options: ['', ...VEHICLE_TYPES] },
      { key: 'regNo', label: '登録番号' }, { key: 'driver', label: '運転者', w: 6 }, { key: 'owner', label: '所有者', w: 6 },
    ], { max: MAX.vehicles, add: '車両等を足す' })}
    <label>態様<textarea data-path="case.manner" rows="2">${esc(k.manner)}</textarea></label>
  </section>
  <section class="card">
    <h2>責任原因</h2>
    ${rowsTable('case.liability', [
      { key: 'subject', label: '責任主体', w: 6 }, { key: 'basis', label: '根拠', type: 'select', options: LIABILITY_BASES },
      { key: 'detail', label: '内容（過失の内容など）' }, { key: 'evidence', label: '証拠', w: 5 },
    ], { max: MAX.liability, add: '責任原因を足す' })}
  </section>
  <section class="card">
    <h2>受傷内容・治療経過</h2>
    <div class="grid2">
      <label>生年月日${dateIn(`case.birth`, ``)}</label>
      <label>職業<input data-path="case.job" value="${esc(k.job)}"></label>
    </div>
    <label>傷病名<input data-path="case.injury" value="${esc(k.injury)}"></label>
    ${rowsTable('case.treatments', [
      { key: 'name', label: '医療機関等', list: 'hosp-list' }, { key: 'kind', label: '入院/通院', type: 'select', options: ['入院', '通院'], w: 5 },
      { key: 'start', label: '開始', type: 'date' }, { key: 'end', label: '終了', type: 'date' },
    ], { max: MAX.treatments, add: '治療経過を足す' })}
    <div class="grid2">
      <label>区分${sel('case.fixedLabel', ['症状固定日', '死亡日'], '区分')}</label>
      <label>${esc(k.fixedLabel || '症状固定日')}${dateIn(`case.fixedDate`, ``)}</label>
    </div>
    <p class="hint">症状固定時（死亡時）の年齢 ${calc('fixedAge')}（逸失利益の始期。共通書式と同じく満年齢）</p>
  </section>
  <section class="card">
    <h2>後遺障害</h2>
    ${rowsTable('case.sequelae', [
      { key: 'part', label: '部位・内容' },
      { key: 'jibaiCode', label: '自賠責の等級', type: 'select', options: GRADE_CODES, rerender: true },
      { key: 'jibaiNo', label: '号', type: 'num', w: 3, off: (r) => !/^I/.test(r.jibaiCode || ''), offPh: '' },
      { key: 'same', label: '自賠責認定と同じ', type: 'check', text: '同じ', rerender: true },
      { key: 'claimCode', label: '主張する等級', type: 'select', options: GRADE_CODES, rerender: true, off: (r) => r.same },
      { key: 'claimNo', label: '号', type: 'num', w: 3, off: (r) => r.same || !/^I/.test(r.claimCode || ''), offPh: '' },
    ], { max: MAX.sequelae, add: '後遺障害を足す' })}
    ${gradePanel()}
    <label>後遺障害についての原告側の主張<input data-path="case.sequelaeClaim" value="${esc(k.sequelaeClaim)}"></label>
    <label>その他<textarea data-path="case.other" rows="2">${esc(k.other)}</textarea></label>
    <p class="hint">共通書式の「事案の概要」の項目です。書き出すときに使います（計算には、生年月日と症状固定日だけを使います）。</p>
  </section>`;
}

// 損害額をどこから取るか（費目ごとの金額 ／ 共通書式に沿った入力）
const sourceSelect = () => `<label>損害額の入れ方<select data-path="detail.enabled" data-bool="1" data-rerender="1">${opt('false', '費目ごとの金額だけを使う', String(!!state.detail.enabled))}${opt('true', '共通書式に沿った入力を使う（入力のない費目は費目ごとの金額）', String(!!state.detail.enabled))}</select></label>`;

function secBills() {
  const d = state.detail;
  return `<section class="card" id="k-bills">
    <h2>治療費・文書料（医療機関・月ごと）</h2>
    ${rowsTable('detail.bills', [
      { key: 'hospital', label: '医療機関', list: 'hosp-list' }, { key: 'ym', label: '年月', type: 'month' },
      { key: 'inDays', label: '入院日数', type: 'num', w: 4 }, { key: 'outDays', label: '通院日数', type: 'num', w: 4 },
      { key: 'amount', label: '金額（円）', type: 'num' }, { key: 'evidence', label: '証拠', w: 5 }, { key: 'note', label: '備考' },
    ], { max: MAX.bills, add: '行を足す' })}
    ${oppLines([7])}
    <p class="hint">合計 ${calc('bills.total')}（入院 ${calc('bills.in')}・通院 ${calc('bills.out')}）。入院日数は入院雑費・入院付添費の日数に、通院日数は通院交通費の日数に使います（共通書式と同じ）。</p>
  </section>
  <section class="card">
    <h2>通院交通費</h2>
    ${rowsTable('detail.transport', [
      { key: 'hospital', label: '医療機関', list: 'hosp-list' },
      { key: 'method', label: '方法', type: 'select', options: TRANSPORT_METHODS, rerender: true },
      { key: 'oneWay', label: '片道の運賃（円）', type: 'num', w: 5, off: (r) => r.method === '自家用車' },
      { key: 'km', label: '片道の距離（km）', type: 'num', w: 4, off: (r) => r.method !== '自家用車' },
      { key: 'perKm', label: '1kmあたり（円）', type: 'num', w: 4, off: (r) => r.method !== '自家用車', ph: '例：15' },
      { key: 'days', label: '日数', type: 'num', w: 4, ph: '自動' }, { key: 'amt', label: '金額（往復）', type: 'calc', calc: (i) => `tr.${i}.amount` },
      { key: 'evidence', label: '証拠', w: 5 }, { key: 'note', label: '備考' },
    ], { max: MAX.transport, add: '行を足す' })}
    ${oppLines([11])}
    <p class="hint">日数を空けると、上の表のその医療機関の通院日数の合計を使います。金額は、公共交通機関なら 片道の運賃 × 2 × 日数、自家用車なら 片道の距離 × 1km あたりの額（ガソリン代等） × 2 × 日数 です（円未満は切り捨て）。駐車場代・高速道路料金は「その他の療養費」に入れてください。</p>
  </section>`;
}

// 共通書式の同じ欄を分け合う入力（通院付添費とその他の療養費、既払介護費・将来介護費と介護費）の、残りの行数
const roomFor = (key) => {
  const d = state.detail;
  const block = SHARED[key] || key;
  const used = [block, ...Object.keys(SHARED).filter((k) => SHARED[k] === block)].reduce((t, k) => t + d[k].length, 0);
  return MAX[block] - used + d[key].length;
};
const itemRows = (list, add, labelCol) => rowsTable(list, [
  labelCol || { key: 'label', label: '項目' }, { key: 'amount', label: '金額（円）', type: 'num' }, { key: 'reason', label: '理由等' }, { key: 'evidence', label: '証拠', w: 5 },
], { max: roomFor(list.split('.').pop()), add });

// よく使う費目のボタン（押すと、その費目用の入力行が加わる）
const presetButtons = (items) => `<p class="presets"><span class="sm">よく使う費目：</span>${items.map(([list, label, preset]) => `<button type="button" class="btn small light2" data-act="addRow" data-list="${list}"${preset ? ` data-label="${esc(preset)}"` : ''}${roomFor(list.split('.').pop()) <= state.detail[list.split('.').pop()].length ? ' disabled' : ''}>＋ ${esc(label)}</button>`).join('')}</p>`;

function careTables(c) {
  const d = state.detail;
  const ts = d.tsukisoi.length ? `<h4 class="sub2">通院付添費</h4>${rowsTable('detail.tsukisoi', [
    { key: 'label', label: '項目', ph: '通院付添費' },
    { key: 'price', label: '日額（円）', type: 'num', rerender: true },
    { key: 'count', label: '付添日数', type: 'num', w: 4, ph: c.outDaysTotal ? `${c.outDaysTotal}（通院日数）` : '通院日数', rerender: true },
    { key: 'amt', label: '金額', type: 'calc', calc: (i) => `ts.${i}.amount` },
    { key: 'reason', label: '理由等', ph: (r, i) => c.tsukisoi[i]?.autoReason || '' },
    { key: 'evidence', label: '証拠', w: 5 },
  ], { max: roomFor('tsukisoi'), add: null })}
  <p class="hint">日額 × 付添日数です（円未満は切り捨て）。日額の下書きは${esc(akaiSrc(AKAI.standards.tsukisoi.page))}の基準（${yen(AKAI.standards.tsukisoi.daily)}）です。付添日数を空けると、上の「治療費・文書料」の通院日数の合計を使います。理由等を空けると、計算式を書きます。</p>` : '';
  return { ts };
}

function careSection(c) {
  const d = state.detail;
  const past = d.carePast.length ? `<h4 class="sub2">既払介護費（症状固定後から算定日まで）</h4>${rowsTable('detail.carePast', [
    { key: 'label', label: '項目', ph: '介護費（既払）' },
    { key: 'unit', label: '単位', type: 'select', options: CARE_PAST_UNITS, rerender: true },
    { key: 'price', label: '単価（円）', type: 'num', rerender: true, off: (r) => r.unit === '実費', offPh: '—' },
    { key: 'start', label: '始期', type: 'date', rerender: true },
    { key: 'end', label: '終期', type: 'date', rerender: true },
    { key: 'count', label: '日数・月数', type: 'num', w: 4, rerender: true, off: (r) => r.unit === '実費', offPh: '—', ph: (r) => (r.unit === '月額' ? '月数' : '期間から') },
    { key: 'amount', label: '実費（円）', type: 'num', off: (r) => r.unit !== '実費', offPh: '—' },
    { key: 'amt', label: '金額', type: 'calc', calc: (i) => `cp.${i}.amount` },
    { key: 'reason', label: '理由等', ph: (r, i) => c.carePast[i]?.autoReason || '' },
    { key: 'evidence', label: '証拠', w: 5 },
  ], { max: roomFor('carePast'), add: null })}
  <p class="hint">日額なら 日額 × 日数（日数を空けると始期から終期までの日数）、月額なら 月額 × 月数、実費なら入れた額です。</p>` : '';
  const l = d.life;
  const life = c.life;
  const future = d.careFuture.length ? `<h4 class="sub2">将来介護費</h4>${rowsTable('detail.careFuture', [
    { key: 'label', label: '項目', ph: '将来介護費' },
    { key: 'unit', label: '単位', type: 'select', options: CARE_FUTURE_UNITS, rerender: true },
    { key: 'price', label: '単価（円）', type: 'num', rerender: true },
    { key: 'span', label: '始期', type: 'calc', calc: (i) => `cf.${i}.start` },
    { key: 'endMode', label: '終期', type: 'select', options: [['life', '平均余命まで'], ['age', '年齢を入れる']], rerender: true },
    { key: 'endAge', label: '終期年齢', type: 'num', w: 4, rerender: true, off: (r) => r.endMode !== 'age', offPh: '余命' },
    { key: 'coef', label: '係数', type: 'calc', calc: (i) => `cf.${i}.coef` },
    { key: 'amt', label: '金額', type: 'calc', calc: (i) => `cf.${i}.amount` },
    { key: 'benefit', label: '介護保険の給付見込み（月額・U12 案B）', type: 'num', rerender: true },
    { key: 'selfPay', label: '自己負担分のみ', type: 'check', text: '自己負担分', rerender: true },
    { key: 'reason', label: '理由等', ph: (r, i) => c.careFuture[i]?.autoReason || c.careFuture[i]?.error || '' },
    { key: 'evidence', label: '証拠', w: 5 },
  ], { max: roomFor('careFuture'), add: null })}
  <div class="grid4 life">
    <label>性別${sel('detail.life.sex', [['', '選んでください'], ['男', '男'], ['女', '女']], '性別', ' data-rerender="1"')}</label>
    <label>平均余命の基準${sel('detail.life.basis', Object.entries(LIFE_BASES), '平均余命の基準', ' data-rerender="1"')}</label>
    ${l.basis === 'manual'
      ? `<label>平均余命（年）${numIn('detail.life.years', '平均余命（年）', ' data-rerender="1"')}</label>`
      : `<label>使う表${sel('detail.life.pick', Object.entries(LIFE_TABLE_PICKS), '使う表', ' data-rerender="1"')}</label><label>年未満の端数${sel('detail.life.rounding', Object.entries(LIFE_ROUNDINGS), '年未満の端数', ' data-rerender="1"')}</label>`}
  </div>
  <p class="${life.ok ? 'msg info' : 'msg warn'}">${esc(life.ok ? life.text : life.msg)}${life.note ? ` ${esc(life.note)}` : ''}</p>
  <p class="hint">近親者付添人の日額の基準は ${yen(AKAI.standards.careFuture.daily)}、職業付添人は実費全額です（${esc(akaiSrc(AKAI.standards.careFuture.page))}）。1行目の単価の下書きは近親者付添人の基準です。1行が1つの期間です（例：親族介護 → 職業介護）。1行目の始期は既払介護費の最後の終期の年齢（既払介護費がなければ症状固定時の年齢）、2行目からは前の行の終期です。金額は 年額（日額 × 365、月額 × 12）× ライプニッツ係数 で、係数は逸失利益と同じく症状固定時を基準に法定利率で計算します（民法417条の2第2項・722条1項）。
  平均余命は、厚生労働省「簡易生命表」（${esc(DATA.lifeTables.tables[0].label)}〜${esc(DATA.lifeTables.tables[DATA.lifeTables.tables.length - 1].label)}）の男女別・年齢別の平均余命を使います。「その日に公表済みの最新の表」は、基準日までに公表された表のうち最新のもの、「その年の表」は基準日の年の表です（公表は毎年7月ごろ）。
  介護保険の給付見込みは、論点 U12 で「将来の給付見込みも控除する」を選んだときだけ使います。出典：<a href="${esc(DATA.lifeTables.sourceUrl)}" target="_blank" rel="noopener">${esc(DATA.lifeTables.source)}</a></p>` : '';
  return past + future;
}

function secDamages() {
  const d = state.detail;
  const m = d.enabled ? mergedOf(state) : null;
  const unusedGroups = m ? m.covered : new Set();
  const used = m ? [...m.detail.map((x) => ({ ...x, src: '共通書式に沿った入力' })), ...m.simple.map((x) => ({ ...x, src: '費目ごとの金額' }))] : [];
  return `<section class="card">
    <h2>損害（費目ごと）</h2>
    ${sourceSelect()}
    ${d.enabled ? '<p class="hint">費目ごとに、「共通書式に沿った入力・書き出し」の画面に入力があればそれを使い、なければ下の表の金額を使います。</p>' : ''}
    <table class="rows simple"><thead><tr><th>費目</th><th>内訳のメモ</th><th>金額（円）</th><th></th></tr></thead><tbody>
    ${state.damages.map((x, i) => `<tr${unusedGroups.has(x.group) ? ' class="unused"' : ''}>
      <td><select data-path="damages.${i}.group" aria-label="費目" data-rerender="1">${Object.entries(GROUPS).map(([k, v]) => opt(k, v, x.group)).join('')}</select>${unusedGroups.has(x.group) ? '<span class="tag">共通書式の入力を使うため、この行は使いません</span>' : ''}</td>
      <td><input data-path="damages.${i}.label" value="${esc(x.label)}" aria-label="内訳のメモ"></td>
      <td><input data-path="damages.${i}.amount" inputmode="numeric" class="num" value="${esc(x.amount)}" aria-label="金額"></td>
      <td><button class="x" data-act="delDamage" data-i="${i}" aria-label="この行を消す">×</button></td></tr>`).join('')}
    </tbody></table>
    <button class="btn" data-act="addDamage">＋ 費目を足す</button>
    ${d.enabled ? `<h3 class="sub">計算に使う損害</h3>
    ${used.length ? `<table class="list"><thead><tr><th>費目</th><th>内訳</th><th>入力元</th><th>金額</th></tr></thead><tbody>${used.map((x) => `<tr><td>${esc(GROUPS[x.group])}</td><td>${esc(x.label)}</td><td class="sm">${esc(x.src)}</td><td class="num">${yen(num(x.amount))}</td></tr>`).join('')}<tr class="total"><th colspan="3">合計</th><td class="num">${yen(used.reduce((t, x) => t + num(x.amount), 0))}</td></tr></tbody></table>` : '<p class="hint">まだ入力がありません。</p>'}
    <p><button type="button" class="btn light2" data-act="screen" data-screen="kyotsu">共通書式に沿って入力する →</button></p>` : ''}
    <p class="hint">弁護士費用は下の「計算方法」で計算します（ここには入れません）。物損は下の「物損（費目ごと）」で入れます。</p>
  </section>`;
}

// ---------- 死亡事案（相続人ごとに計算する） ----------
let sz = null;            // 読み込んだ souzokufig の JSON（この画面を開いている間だけ持つ）
let szCands = [];         // 被相続人の候補
let szInfo = null;        // 取り込んだときの注意・計算方法
function secDeath() {
  const d = state.death;
  const chk = d.heirs.length ? shareCheck(d.heirs) : null;
  return `<section class="card" id="m-death">
    <h2>死亡事案（相続人ごとに計算する）</h2>
    <label class="check"><input type="checkbox" data-path="death.enabled" data-rerender="1"${d.enabled ? ' checked' : ''}> 被害者が亡くなった事案として、相続人ごとに計算する</label>
    ${d.enabled ? `
    <p class="hint">上の「損害（費目ごと）」と既払金は、被相続人（亡くなった被害者）の分として入れます。相続人ごとに、その損害と既払金を相続分で費目ごとに分け、固有の損害（遺族固有の慰謝料など。民法711条）と、その相続人だけが受けた給付（遺族年金など）を加えて計算し直します（民法896条）。遅延損害金・充当・主文も相続人ごとです。</p>
    <div class="grid2">
      <label>被相続人（被害者）<input data-path="death.decedent" value="${esc(d.decedent)}" placeholder="氏名"></label>
      <label>死亡日${dateIn(`death.deathDate`, ``)}</label>
    </div>
    <div class="szload">
      <label>相続関係説明図等メーカーの JSON から相続人を取り込む<input type="file" id="sz-file" accept=".json,application/json"></label>
      ${szCands.length > 1 ? `<label>誰の相続ですか<select data-act="szPick"><option value="">選んでください</option>${szCands.map((c) => `<option value="${esc(c.id)}">亡${esc(c.name)}${c.date ? `（${esc(wareki(c.date))}死亡）` : ''}</option>`).join('')}</select></label>` : ''}
      <p class="hint">相続人と、第1次の相続（被害者の相続）の遺産に対する割合を、具体的事情（相続放棄・遺産分割・遺言など）を考慮して取り込みます。被害者の死亡の後に亡くなった相続人がいるとき（数次相続）は、その人の相続人に割り当てます。読み込んだ JSON はこの画面の中だけで使い、どこにも送りません。</p>
      ${szInfo ? `<div class="msg ${szInfo.warnings.length ? 'warn' : 'ok'}">${esc(szInfo.title)}${szInfo.used.length ? `<br><span class="sm">${szInfo.used.map(esc).join('、')}</span>` : ''}${szInfo.warnings.length ? `<ul>${szInfo.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</div>` : ''}
    </div>
    <h3 class="sub">相続人</h3>
    ${rowsTable('death.heirs', [
      { key: 'name', label: '氏名', w: 7 }, { key: 'relation', label: '続柄', w: 5, list: 'relations' }, { key: 'share', label: '相続分', w: 4, ph: '1/2' },
      { key: 'own', label: '固有の慰謝料（円）', type: 'num' }, { key: 'ownOtherLabel', label: 'その他の固有の損害（項目）', w: 6 }, { key: 'ownOther', label: '金額（円）', type: 'num' },
    ], { max: HEIR_MAX, add: '相続人を足す' })}
    <datalist id="relations">${RELATIONS.map((r) => `<option value="${esc(r)}">`).join('')}</datalist>
    ${chk && !chk.ok ? `<p class="msg warn">${esc(chk.message)}</p>` : ''}
    <p class="hint">相続分は「1/2」のような分数で入れます（相続人は${HEIR_MAX}人まで。共通書式の相続等一覧表は8人分なので、9人目以降は相続等一覧表を複製したシートに8人ずつ書きます）。遺族固有の慰謝料（民法711条）があるときは、共通書式の責任原因の根拠に民法711条を加えます。遺族年金・労災の遺族補償給付は、既払金の「受取人」で受給権者を選ぶと、その人が相続した逸失利益からだけ控除します（${caseLink('H05-03-24')}）。物損は、被相続人の物損の請求額を相続分で分けます。</p>` : ''}
  </section>`;
}
function applySouzoku(decId) {
  const today = localToday();
  const r = heirsFromSouzokufig(sz, decId, today);
  if (state.death.heirs.some((h) => h.name || h.share) && !window.confirm('今の相続人の入力を、読み込んだ JSON の相続人で置き換えます。よろしいですか。')) return;
  state.death.heirs = r.heirs.slice(0, HEIR_MAX);
  state.death.decedent = r.decedentName;
  const c = szCands.find((x) => x.id === decId);
  if (c?.date) state.death.deathDate = c.date;
  state.death.source = 'souzokufig';
  for (const p of state.payments) p.heir = '';
  const warnings = [...r.warnings];
  if (r.heirs.length > HEIR_MAX) warnings.push(`取得する人が${r.heirs.length}人いますが、${HEIR_MAX}人目までを取り込みました。`);
  szInfo = { title: `亡${r.decedentName}の相続について、${state.death.heirs.length}人を取り込みました（具体的事情を考慮した割合）。既払金の受取人は選び直してください。`, warnings, used: r.used };
  renderForm(); renderResult();
}
function onSouzokuFile(f) {
  f.text().then((t) => {
    sz = readSouzokufig(t);
    szCands = decedentCandidates(sz);
    szInfo = null;
    if (!szCands.length) { szInfo = { title: '亡くなった人（死亡の記録のある人）が見つかりません。', warnings: [], used: [] }; renderForm(); return; }
    if (szCands.length === 1) applySouzoku(szCands[0].id);
    else { szInfo = { title: `亡くなった人が${szCands.length}人います。誰の相続かを選んでください。`, warnings: [], used: [] }; renderForm(); }
  }).catch((e) => { szInfo = { title: `読み込めません：${e.message}`, warnings: [], used: [] }; renderForm(); });
}
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// 結果の欄：相続人ごとの請求額
function heirsResult(v) {
  if (!v.death) return '';
  const withProp = v.death.propertyTotal > 0;
  const rows = v.death.heirs.map(({ heir, view, property }) => {
    if (!view.ok) return `<tr><th>${esc(heir.name || heir.key)}</th><td>${esc(heir.share)}</td><td colspan="${withProp ? 7 : 5}" class="sm">${esc(view.errors.join(' '))}</td></tr>`;
    const r = view.r, f = parseShare(heir.share);
    const total = r.principal + r.attorney + (view.input.endDate ? (r.unpaidInterest ?? r.interestArrears) : r.interestArrears) + r.fixedInterest;
    return `<tr><th>${esc(heir.name || heir.key)}<br><span class="sm">${esc(heir.relation)}</span></th><td>${esc(shareText(f))}</td><td class="num">${yen(r.damageTotal)}</td><td class="num">${yen(r.afterNegligence)}</td><td class="num">${yen(r.principal)}</td><td class="num">${r.attorney ? yen(r.attorney) : '—'}</td><td class="num"><b>${yen(total)}</b></td>${withProp ? `<td class="num">${yen(property || 0)}</td><td class="num"><b>${yen(total + (property || 0))}</b></td>` : ''}</tr>`;
  }).join('');
  const shubun = v.death.heirs.filter((x) => x.view.ok).map(({ heir, view, property }) => {
    const t = shubunText(view);
    const pt = withProp ? propertyShubunText(property, view.input) : '';
    return `<li><b>${esc(heir.name || heir.key)}</b>：${withProp ? '人損 ' : ''}${esc(t.text)}${t.note ? `<br><span class="sm">${esc(t.note)}</span>` : ''}${pt ? `<br>物損 ${esc(pt)}` : ''}</li>`;
  }).join('');
  return `<h2 class="part">相続人ごとの請求額</h2>
  <div class="scroll"><table class="list"><thead><tr><th>相続人</th><th>相続分</th><th>損害額（相続分＋固有）</th><th>過失相殺後</th><th>残元本</th><th>弁護士費用</th><th>${withProp ? '人損の請求額' : '請求額'}</th>${withProp ? '<th>物損（相続分）</th><th>合計</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>
  <p class="shubun"><span>相続人ごとの請求額（主文の形）</span></p><ul class="refs">${shubun}</ul>
  <p class="hint">被相続人の損害と、受取人を決めていない既払金を、相続分で費目ごとに分け（円未満切り捨て）、固有の損害と、その相続人だけが受けた給付を加えて、相続人ごとに計算しています。${withProp ? `物損は、被相続人の物損の請求額（${yen(v.death.propertyTotal)}。控除後と弁護士費用の合計）を相続分で分けています（円未満切り捨て。共通書式の相続等一覧表の物的損害の欄と同じ）。物損の遅延損害金は事故日から付けています。` : ''}下の「被相続人の損害（相続前）」は、相続人ごとに分ける前の被相続人の分です（受取人を決めた既払金と固有の損害を含みません）。</p>
  <h2 class="part">被相続人の損害（相続前）</h2>`;
}

// ---------- 物損（費目ごと。「計算」の画面） ----------
// 人損の「損害（費目ごと）」と同じく、費目ごとに、共通書式に沿った入力（物損の欄）に金額があればそれを、なければこの表の金額を使う
const propSourceSelect = () => `<label>物損の入れ方<select data-path="property.enabled" data-bool="1" data-rerender="1">${opt('false', '費目ごとの金額だけを使う', String(!!state.property.enabled))}${opt('true', '共通書式に沿った入力を使う（入力のない費目は費目ごとの金額）', String(!!state.property.enabled))}</select></label>`;
const COVER_OPTS = [['', '案による'], ['yes', '対象'], ['no', '対象外']];
function u13Details() {
  const u = issueOf('U13'), u13 = state.options.U13 || 'A', on = num(state.property.insurance.paid) > 0;
  return `<details class="issue${on ? ' rel' : ''}" data-issue="U13"${on ? ' open' : ''}><summary><span class="t">U13 ${esc(u.title)}</span> <span class="cur">案${esc(u13)}：${esc(u.options[u13])}</span></summary>
      <label>案を選ぶ<select data-path="options.U13" data-rerender="1">${Object.entries(u.options).map(([k2, v2]) => opt(k2, `案${k2}：${v2}${k2 === u.default ? '（初期値）' : ''}`, u13)).join('')}</select></label>
      <span class="hint">${esc(u.status)}</span></details>`;
}
function secPropertySimple() {
  const pr = state.property, pc = propertyOf(state);
  const u13 = state.options.U13 || 'A';
  const coverNote = (k) => (defaultCover(k, u13) ? '対象' : '対象外');
  const used = pc.rows.filter((r) => r.amount);
  return `<section class="card" id="m-property">
    <h2>物損（費目ごと）</h2>
    ${propSourceSelect()}
    ${pr.enabled ? '<p class="hint">費目ごとに、「共通書式に沿った入力・書き出し」の画面の「物損」に入力があればそれを使い、なければ下の表の金額を使います。</p>' : ''}
    <table class="rows simple"><thead><tr><th>費目</th><th>内訳のメモ</th><th>金額（円）</th><th>車両保険</th><th></th></tr></thead><tbody>
    ${state.propertyDamages.map((x, i) => `<tr${pc.covered.has(x.kind) ? ' class="unused"' : ''}>
      <td><select data-path="propertyDamages.${i}.kind" aria-label="費目" data-rerender="1">${Object.entries(PROP_KINDS).map(([k, v]) => opt(k, v, x.kind)).join('')}</select>${pc.covered.has(x.kind) ? '<span class="tag">共通書式の入力を使うため、この行は使いません</span>' : ''}</td>
      <td><input data-path="propertyDamages.${i}.label" value="${esc(x.label)}" aria-label="内訳のメモ"${x.kind === 'extra' ? ' placeholder="項目名"' : ''}></td>
      <td><input data-path="propertyDamages.${i}.amount" inputmode="numeric" class="num" value="${esc(x.amount)}" aria-label="金額"></td>
      <td><select data-path="propertyDamages.${i}.cover" aria-label="車両保険の対象">${COVER_OPTS.map(([k, v]) => opt(k, k ? v : `${v}（${coverNote(x.kind)}）`, x.cover)).join('')}</select></td>
      <td><button class="x" data-act="delRow" data-list="propertyDamages" data-i="${i}" aria-label="この行を消す">×</button></td></tr>`).join('')}
    </tbody></table>
    <button class="btn" data-act="addRow" data-list="propertyDamages">＋ 費目を足す</button>
    <div class="grid2">
      <label>過失割合（%。物損）<input data-path="property.negligencePercent" inputmode="decimal" value="${esc(pr.negligencePercent)}" placeholder="空欄なら上の過失割合（${esc(state.basic.negligencePercent || '0')}%）"></label>
      <label>弁護士費用（物損。円）${numIn('property.attorney', '物損の弁護士費用')}</label>
      <label>車両保険金の支払額（円。自分の車両保険から）${numIn('property.insurance.paid', '車両保険金の支払額', ' data-rerender="1"')}</label>
      <label>免責額（円。記載用）${numIn('property.insurance.deductible', '免責額')}</label>
    </div>
    ${u13Details()}
    <h3 class="sub">相手方の対物賠償保険金など（全額を控除）</h3>
    ${rowsTable('property.paid', [
      { key: 'label', label: '項目', ph: '被告の対物賠償保険金' }, { key: 'amount', label: '金額', type: 'num' }, { key: 'date', label: '支払日', type: 'date' }, { key: 'note', label: 'メモ' },
    ], { max: PROP_PAID_ROWS, add: '既払金を足す' })}
    ${pr.enabled && used.length ? `<h3 class="sub">計算に使う物損</h3><table class="list"><thead><tr><th>費目</th><th>内訳</th><th>入力元</th><th>車両保険</th><th>金額</th></tr></thead><tbody>${used.map((r) => `<tr><td>${esc(r.label)}</td><td>${esc(r.reason)}</td><td class="sm">${r.src === 'simple' ? '費目ごとの金額' : '共通書式に沿った入力'}</td><td class="sm">${r.cover ? '対象' : '—'}</td><td class="num">${yen(r.amount)}</td></tr>`).join('')}<tr class="total"><th colspan="4">合計</th><td class="num">${yen(pc.subtotal)}</td></tr></tbody></table>` : ''}
    <p class="hint">物損の請求額 ${calc('prop.total')}（控除後 ${calc('prop.deducted')}）。経済的全損の判定（修理費と時価額・買替諸費用の比較）、評価損の割合、代車費用・休車損の日額×日数、共通書式への書き出しは、「共通書式に沿った入力・書き出し」の画面の「物損」で行います。車両保険金は保険法25条（裁判基準差額説）で、保険会社が代位する額を控除します。</p>
    ${pr.enabled ? '' : '<p><button type="button" class="btn light2" data-act="screen" data-screen="kyotsu">共通書式に沿って物損を入力する →</button></p>'}
  </section>`;
}

// ---------- 赤い本（令和8年版 上巻）の基準から入れる ----------
const akaiOpen = new Set();
const akaiDetails = (id, title, body) => `<details class="wage" data-akai="${id}"${akaiOpen.has(id) ? ' open' : ''}><summary>${esc(title)}</summary>${body}</details>`;
function funeralNote(d) {
  const cap = AKAI.standards.funeral.cap;
  const over = d.otherActive.filter((r) => /葬儀|葬祭/.test(r.label || '') && Number(String(r.amount).replace(/[,，]/g, '')) > cap);
  return over.length ? `<p class="msg warn">葬儀費が${yen(cap)}を超えています。赤い本の基準は${yen(cap)}（これを下回る場合は実費）です（${esc(akaiSrc(AKAI.standards.funeral.page))}）。</p>` : '';
}
// 併合等級（自動）と採用する等級
function gradePanel() {
  const k = state.case;
  const ag = adoptedGrade(k);
  const graded = k.sequelae.filter((q) => { const c = sequelaCode(q); return c && c !== 'none'; }).length;
  if (!graded) return '';
  return `<div class="grid2"><p class="msg info">${graded >= 2 ? '併合等級（自動）' : '等級'}：${esc(ag.auto ? ag.auto.text : '')}</p>
    <label>採用する等級${sel('case.sequelaeGrade', [['', `自動（${ag.auto ? gradeLabel(ag.auto.code) : '—'}）`], ...GRADE_CODES.filter(([c]) => c && c !== 'none')], '採用する等級', ' data-rerender="1"')}</label></div>
    <p class="hint">主張する等級（「自賠責認定と同じ」なら自賠責の等級）から、自動車損害賠償保障法施行令2条1項3号ロ〜ホの併合の規定で併合等級を出します（5級以上が二以上なら重い方の3級上位、8級以上が二以上なら2級上位、13級以上が二以上なら1級上位、それ以外は重い方の等級）。序列の調整や組合せ等級など、異なる見解を採るときは「採用する等級」を選んでください。採用する等級は、逸失利益の労働能力喪失率と後遺障害慰謝料の等級の初期値になり、後遺障害が二以上あるときは共通書式の「原告側主張」（後遺障害についての原告側の主張が空のとき）に「併合○級」と書きます。</p>`;
}

// 後遺障害等級から労働能力喪失率（労働能力喪失率表）を入れる
let lossGrade = '';
function lossRatePanel() {
  const guess = gradeFromSequelae(state.case);
  const g = lossGrade || (guess ? String(guess) : '');
  const rate = lossRateOf(g);
  const ps = state.detail.ippitsu.periods;
  return `<div class="presets"><label class="inline">等級から喪失率を入れる<select data-act="lossGrade" aria-label="後遺障害等級">${['', ...LOSS_RATES.byGrade.map((_, i) => String(i + 1))].map((k) => `<option value="${k}"${k === g ? ' selected' : ''}>${k ? `${k}級（${LOSS_RATES.byGrade[Number(k) - 1]}%）` : '等級を選ぶ'}</option>`).join('')}</select></label>
    ${ps.map((_, i) => `<button type="button" class="btn small light2" data-act="lossRateFill" data-i="${i}" data-grade="${esc(g)}"${rate === null ? ' disabled' : ''}>期間${i + 1}に入れる</button>`).join('')}
    <span class="sm">${esc(LOSS_RATES.source)}の労働能力喪失率表の値です${!lossGrade && guess ? `（後遺障害の欄の採用する等級から${guess}級を選んでいます）` : ''}。</span></div>`;
}
function lossEndPanel(cd) {
  const r = akaiLossEnd(state.detail.life, state.case, { accidentDate: state.basic.accidentDate });
  return `<p class="presets"><button type="button" class="btn small light2" data-act="akaiLossEnd"${r.ok ? '' : ' disabled'}>終期の目安を入れる（赤い本 111頁）</button><span class="sm">${esc(r.ok ? r.text : r.msg)}${r.ok ? '。基礎収入を入れた最後の期間の終期に入れます。' : ''}</span></p>`;
}
function solatiumPanel(cd) {
  const a = state.detail.akai;
  const inj = akaiInjury(a);
  const st = AKAI.standards;
  const gradeGuess = gradeFromSequelae(state.case);
  if (!a.grade && gradeGuess) a.grade = String(gradeGuess);
  const seq = akaiSequela(a.grade);
  const death = st.death.items;
  const di = death.findIndex((x) => x[0] === a.death);
  const dAmt = di < 0 ? null : (death[di][1] === death[di][2] ? death[di][1] : (a.deathAmount !== '' ? Number(a.deathAmount) : null));
  const body = `
    <h4 class="sub2">入通院慰謝料（別表I・II）</h4>
    <div class="grid4">
      <label>使う表${sel('detail.akai.table', [['I', '別表I（原則）'], ['II', '別表II（むち打ち症で他覚所見がない場合等）']], '使う表', ' data-rerender="1"')}</label>
      <label>入院日数${numIn('detail.akai.inDays', '入院日数', ` data-rerender="1" placeholder="${cd.inDaysTotal || ''}"`)}</label>
      <label>通院期間（日）${numIn('detail.akai.outDays', '通院期間（日）', ' data-rerender="1"')}</label>
      <label>実通院日数${numIn('detail.akai.visits', '実通院日数', ` data-rerender="1" placeholder="${cd.outDaysTotal || ''}"`)}</label>
      <label>増額（%）${numIn('detail.akai.up', '増額（%）', ' data-rerender="1" placeholder="例：20"')}</label>
    </div>
    <p><label class="check inline"><input type="checkbox" data-path="detail.akai.long" data-rerender="1"${a.long ? ' checked' : ''}>通院が長期にわたるので、実通院日数の${st.injury.longVisitFactor[a.table === 'II' ? 'II' : 'I']}倍を通院期間の目安にする（${esc(akaiSrc(st.injury.page))}）</label></p>
    <p class="presets"><button type="button" class="btn small light2" data-act="akaiPeriods">治療経過から入院日数・通院期間・実通院日数を入れる</button></p>
    <p class="${inj.ok ? 'msg info' : 'msg warn'}">${esc(inj.ok ? inj.text : inj.msg)}</p>
    <p class="presets"><button type="button" class="btn small" data-act="akaiSolatium" data-kind="入通院慰謝料"${inj.ok ? '' : ' disabled'}>入通院慰謝料の行に入れる</button></p>
    <h4 class="sub2">後遺障害慰謝料</h4>
    <div class="grid4"><label>等級${sel('detail.akai.grade', [['', '選んでください'], ...st.sequela.byGrade.map((v, i) => [String(i + 1), `${i + 1}級（${yen(v)}）`])], '等級', ' data-rerender="1"')}</label></div>
    <p class="presets"><button type="button" class="btn small" data-act="akaiSolatium" data-kind="後遺障害慰謝料"${seq ? '' : ' disabled'}>後遺障害慰謝料の行に入れる</button>${seq ? `<span class="sm">${esc(seq.text)}</span>` : ''}</p>
    <h4 class="sub2">死亡慰謝料</h4>
    <div class="grid4"><label>被害者${sel('detail.akai.death', [['', '選んでください'], ...death.map((x) => [x[0], `${x[0]}（${x[1] === x[2] ? yen(x[1]) : `${yen(x[1])}〜${yen(x[2])}`}）`])], '被害者', ' data-rerender="1"')}</label>
      ${di >= 0 && death[di][1] !== death[di][2] ? `<label>額（${yen(death[di][1])}〜${yen(death[di][2])}）${numIn('detail.akai.deathAmount', '死亡慰謝料の額', ' data-rerender="1"')}</label>` : ''}</div>
    <p class="presets"><button type="button" class="btn small" data-act="akaiSolatium" data-kind="死亡慰謝料"${dAmt ? '' : ' disabled'}>死亡慰謝料の行に入れる</button></p>
    <p class="hint">赤い本（公益財団法人日弁連交通事故相談センター東京支部編『民事交通事故訴訟 損害賠償額算定基準』令和8年版上巻）の基準額を参照して計算しています。出典（入通院慰謝料 218〜220頁、後遺障害慰謝料 223頁、死亡慰謝料 209頁）は、入れた理由等にも書きます。入通院慰謝料は、30日を1月として月数にし、月に満たない日数は前後の月の額の差を日割りしています（この日割りは表の見方には書かれていない、このアプリの計算方法です）。表の範囲を超える月数は、表の見方4により1月につき「15月の基準額 − 14月の基準額」を加えます。表の中で記載のない欄（入院と通院の合計が20月を超える欄）は、入院が1月少ない欄に入院の差を、通院が1月少ない欄に通院の差を加えた額の大きい方としています（このアプリの扱い）。入れた額は下書きなので、事情に応じて直してください。</p>`;
  return akaiDetails('solatium', '赤い本の基準から入れる', body);
}

// 賃金センサスから休業損害の日額・逸失利益の基礎収入を入れる（条件は休業損害と逸失利益で共通）
const wageOpen = new Set();   // 開いている「賃金センサスから入れる」（入力し直しで画面を作り直しても開いたままにする）
const WAGE_EDUS = [['all', '学歴計'], ['中学', '中学'], ['高校', '高校'], ['専門学校', '専門学校（令和2年から）'], ['高専・短大', '高専・短大'], ['大学', '大学（令和元年以前は大学・大学院）'], ['大学院', '大学院（令和元年以前は大学・大学院）']];
function wagePanel(target) {
  const w = state.detail.wage;
  const r = wageCensus(w, state.case, { accidentDate: state.basic.accidentDate });
  const ts = DATA.wageCensus.tables;
  const periods = target === 'kyugyo' ? state.detail.kyugyo.periods : state.detail.ippitsu.periods;
  const btns = periods.map((_, i) => `<button type="button" class="btn small" data-act="wageFill" data-target="${target}" data-i="${i}"${r.ok ? '' : ' disabled'}>期間${i + 1}の${target === 'kyugyo' ? '日額' : '基礎収入'}に入れる</button>`).join('');
  return `<details class="wage" data-wage="${target}"${wageOpen.has(target) ? ' open' : ''}><summary>賃金センサスから入れる</summary>
    <div class="grid4">
      <label>どの時点${sel('detail.wage.basis', Object.entries(WAGE_BASES), 'どの時点', ' data-rerender="1"')}</label>
      ${w.basis === 'year' ? `<label>年（西暦）${numIn('detail.wage.year', '年', ' data-rerender="1" placeholder="例：2024"')}</label>` : `<label>使う表${sel('detail.wage.pick', Object.entries(WAGE_PICKS), '使う表', ' data-rerender="1"')}</label>`}
      <label>男女${sel('detail.wage.sex', Object.entries(WAGE_SEXES), '男女', ' data-rerender="1"')}</label>
      <label>学歴${sel('detail.wage.edu', WAGE_EDUS, '学歴', ' data-rerender="1"')}</label>
      <label>年齢${sel('detail.wage.age', [['auto', `年齢から選ぶ（${w.basis === 'fixed' ? '症状固定時' : '事故時'}）`], ...DATA.wageCensus.ages.map((a) => [a, wageAgeLabel(a)])], '年齢', ' data-rerender="1"')}</label>
      <label>割合（%）${numIn('detail.wage.rate', '割合', ' data-rerender="1"')}</label>
    </div>
    <p class="${r.ok ? 'msg info' : 'msg warn'}">${r.ok ? `${esc(r.text)}。${target === 'kyugyo' ? `日額 ${yen(r.daily)}（÷365、円未満切り捨て）` : `基礎収入 ${yen(r.rated)}`}` : esc(r.msg)}${r.ok && r.note ? ` ${esc(r.note)}` : ''}</p>
    <p class="presets">${btns}</p>
    <p class="hint">厚生労働省「賃金構造基本統計調査」（${esc(ts[0].label)}〜${esc(ts[ts.length - 1].label)}）の一般労働者・産業計・企業規模計（10人以上）・民営事業所（表番号1）の、男女別・学歴別・年齢階級別の値です。年収＝きまって支給する現金給与額 × 12 ＋ 年間賞与その他特別給与額。「その年の表」は事故日（症状固定日）の年の表（まだない年は最新の表）、「その日に公開済みの最新の表」は e-Stat の公開日がその日までの表のうち最新のものです。令和2年から学歴の区分（専門学校・大学・大学院）と推計の方法が変わっています。入れた額は下書きなので、手で直せます。下の理由等に、出典と条件を書き足します。出典：<a href="${esc(DATA.wageCensus.sourceUrl)}" target="_blank" rel="noopener">${esc(DATA.wageCensus.source)}</a></p>
  </details>`;
}

function secDetailDamages() {
  const d = state.detail;
  const cd = computeDetail(d, state.case, { accidentDate: state.basic.accidentDate, rate: rateOf(state) ?? 0 });
  const one = (key, label, extra = '') => `<tr><th>${esc(label)}</th><td class="n">${extra}</td><td>${inp(`detail.${key}.reason`, ' aria-label="理由等"')}</td><td class="w5">${inp(`detail.${key}.evidence`, ' aria-label="証拠"')}</td></tr>`;
  const stdBtn = (key) => { const s = AKAI.standards[key]; return `<button type="button" class="btn small light2" data-act="akaiDaily" data-key="${key}" title="${esc(`${s.label}：${s.note}（${akaiSrc(s.page)}）`)}">基準 ${yen(s.daily)}</button>`; };
  const dailyRow = (key, label) => `<tr><th>${esc(label)}${stdBtn(key)}</th><td class="n"><span class="inl">${numIn(`detail.${key}.daily`, `${label}の日額`, ' placeholder="日額"')}×${numIn(`detail.${key}.days`, `${label}の日数`, ' placeholder="入院日数"')}</span>${calc(key)}</td><td>${inp(`detail.${key}.reason`, ' aria-label="理由等" placeholder="空欄なら「日額×日数」"')}</td><td class="w5">${inp(`detail.${key}.evidence`, ' aria-label="証拠"')}</td></tr>`;
  return `<section class="card" id="k-active">
    <h2>積極損害</h2>
    <p class="hint">損害額の合計 ${calc('detail.total')}（弁護士費用は「計算」の画面で計算します。物損は下の「物損」で入れます）。</p>
    <div class="scroll"><table class="rows grid fixed"><thead><tr><th>項目</th><th>金額</th><th>理由等</th><th>証拠</th></tr></thead><tbody>
      <tr><th>治療費・文書料</th><td class="n">${calc('item.bills')}</td><td colspan="2" class="sm">上の「治療費・文書料」の合計</td></tr>
      ${one('brace', '装具・器具等購入費', numIn('detail.brace.amount', '装具・器具等購入費'))}
      ${dailyRow('hospMisc', '入院雑費')}
      ${dailyRow('hospCare', '入院付添費')}
      <tr><th>通院交通費</th><td class="n">${calc('item.transport')}</td><td colspan="2" class="sm">上の「治療費・文書料」の合計</td></tr>
    </tbody></table></div>
    ${oppLines([8, 9, 10])}
    <p class="hint">「基準」を押すと、赤い本の基準の日額を入れます（入院雑費 ${yen(AKAI.standards.hospMisc.daily)}：${esc(akaiSrc(AKAI.standards.hospMisc.page))}、入院付添費は近親者付添人 ${yen(AKAI.standards.hospCare.daily)}・職業付添人は実費全額：${esc(akaiSrc(AKAI.standards.hospCare.page))}）。ここまでが共通書式の「療養費」（労災の療養給付の充当の対象。U10 案B）です。対象にしない費用は「その他積極損害」に入れます（共通書式マニュアル）。</p>
    <h3 class="sub">その他の療養費</h3>
    ${presetButtons([['detail.tsukisoi', '通院付添費']])}
    ${careTables(cd).ts}
    ${d.tsukisoi.length ? '<h4 class="sub2">その他（自由に入れる）</h4>' : ''}${itemRows('detail.medicalOther', '行を足す')}${oppLines(rowRange(12, MAX.medicalOther))}
    <h3 class="sub">介護費</h3>
    ${presetButtons([['detail.carePast', '既払介護費'], ['detail.careFuture', '将来介護費']])}
    ${careSection(cd)}
    ${d.carePast.length || d.careFuture.length ? '<h4 class="sub2">その他（自由に入れる）</h4>' : ''}${itemRows('detail.care', '行を足す')}${oppLines(rowRange(22, MAX.care))}
    <p class="hint">介護費は、労災の介護（補償）給付・介護保険の介護給付の充当の対象です。</p>
    <h3 class="sub">その他積極損害（葬儀費用など）</h3>
    ${presetButtons([['detail.otherActive', '葬儀費用', '葬儀費用']])}
    ${itemRows('detail.otherActive', '行を足す')}${oppLines(rowRange(31, MAX.otherActive))}
    ${funeralNote(d)}
    <p class="hint">項目名に「葬儀」「葬祭」を含む行は、葬儀費として扱います（労災の葬祭料等の充当の対象）。葬儀費は ${yen(AKAI.standards.funeral.cap)}、これを下回る場合は実際に支出した額が基準です（${esc(akaiSrc(AKAI.standards.funeral.page))}）。</p>
  </section>
  <section class="card" id="k-passive">
    <h2>休業損害</h2>
    <div class="scroll"><table class="rows grid"><thead><tr><th></th><th>始期</th><th>終期</th><th>日額（円）</th><th>日数の数え方</th><th>日数</th><th>割合（%）</th><th>金額</th></tr></thead><tbody>
    ${d.kyugyo.periods.map((p, i) => `<tr><th>期間${i + 1}</th><td class="n">${calc(`ky.${i}.start`)}</td><td>${dateIn(`detail.kyugyo.periods.${i}.end`, ' aria-label="終期"')}</td>
      <td class="n">${numIn(`detail.kyugyo.periods.${i}.daily`, '日額')}</td><td>${sel(`detail.kyugyo.periods.${i}.mode`, ['休業期間', '休業日数'], '日数の数え方')}</td>
      <td class="n w4">${numIn(`detail.kyugyo.periods.${i}.days`, '休業日数', ' placeholder="期間から"')}${calc(`ky.${i}.days`)}</td><td class="n w4">${numIn(`detail.kyugyo.periods.${i}.rate`, '割合')}</td><td class="n">${calc(`ky.${i}.amount`)}</td></tr>`).join('')}
    </tbody></table></div>
    ${wagePanel('kyugyo')}
    ${oppLines([37])}
    <div class="grid2"><label>理由等<input data-path="detail.kyugyo.reason" value="${esc(d.kyugyo.reason)}"></label><label>証拠<input data-path="detail.kyugyo.evidence" value="${esc(d.kyugyo.evidence)}"></label></div>
    <p class="hint">期間1 の始期は事故日、期間2・3 の始期は前の期間の終期の翌日です。「休業期間」は始期から終期までの日数、「休業日数」は入れた日数を使います（共通書式と同じ）。合計 ${calc('item.kyugyo')}</p>
  </section>
  <section class="card">
    <h2>逸失利益</h2>
    <div class="scroll"><table class="rows grid"><thead><tr><th></th><th>基礎収入（円）</th><th>喪失率（%）</th><th>生活費控除率（%）</th><th>始期年齢</th><th>終期年齢</th><th>係数</th><th>金額</th></tr></thead><tbody>
    ${d.ippitsu.periods.map((p, i) => `<tr><th>期間${i + 1}</th><td class="n">${numIn(`detail.ippitsu.periods.${i}.income`, '基礎収入')}</td><td class="n w4">${numIn(`detail.ippitsu.periods.${i}.lossRate`, '労働能力喪失率')}</td>
      <td class="n w4">${numIn(`detail.ippitsu.periods.${i}.livingRate`, '生活費控除率')}</td><td class="n">${calc(`ip.${i}.start`)}</td><td class="n w4">${numIn(`detail.ippitsu.periods.${i}.endAge`, '終期年齢')}</td>
      <td class="n">${calc(`ip.${i}.coef`)}</td><td class="n">${calc(`ip.${i}.amount`)}</td></tr>`).join('')}
    </tbody></table></div>
    ${lossRatePanel()}
    ${lossEndPanel(cd)}
    ${wagePanel('ippitsu')}
    ${oppLines([38])}
    <div class="grid2"><label>理由等<input data-path="detail.ippitsu.reason" value="${esc(d.ippitsu.reason)}"></label><label>証拠<input data-path="detail.ippitsu.evidence" value="${esc(d.ippitsu.evidence)}"></label></div>
    <p class="hint">期間1 の始期は症状固定時（死亡時）の年齢（上の「受傷内容・治療経過」の生年月日と症状固定日から）、期間2・3 の始期は前の期間の終期です。ライプニッツ係数は症状固定時を基準に法定利率で計算し、小数第4位に丸めます（共通書式と同じ）。合計 ${calc('item.ippitsu')}</p>
    <h3 class="sub">その他消極損害</h3>${itemRows('detail.otherPassive', '行を足す')}${oppLines(rowRange(39, MAX.otherPassive))}
  </section>
  <section class="card" id="k-solatium">
    <h2>慰謝料</h2>
    ${itemRows('detail.solatium', '行を足す', { key: 'kind', label: '項目', type: 'select', options: SOLATIUM_KINDS })}
    ${oppLines(rowRange(44, MAX.solatium))}
    ${solatiumPanel(cd)}
  </section>`;
}

function secPayments() {
  const o = state.options;
  return `<section class="card">
    <h2>既払金・保険給付</h2>
    ${state.payments.length ? '' : '<p class="hint">まだありません。</p>'}
    ${state.payments.map((p, i) => {
      const b2 = BENEFITS[p.type];
      return `<div class="pay">
      <div class="grid3">
        <label>支払日${dateIn(`payments.${i}.date`, ``)}</label>
        <label class="wide">${swatch(colorOf(p.type))}種類<select data-path="payments.${i}.type" data-rerender="1">${PAY_GROUPS.map(([g, list]) => `<optgroup label="${esc(g)}">${list.map((k) => opt(k, BENEFITS[k].label, p.type)).join('')}</optgroup>`).join('')}</select></label>
        <label>金額（円）<input data-path="payments.${i}.amount" inputmode="numeric" class="num" value="${esc(p.amount)}"></label>
      </div>
      ${b2?.application ? `<label>充当の方法<select data-path="payments.${i}.application">${opt('', `計算方法の初期値に従う（${(p.type === 'nini' ? APPLICATION : APPLICATION_JIBAI)[p.type === 'nini' ? o.applicationNini : o.application]}）`, p.application)}${Object.entries(p.type === 'nini' ? APPLICATION : APPLICATION_JIBAI).map(([k, v]) => opt(k, v, p.application)).join('')}</select></label>` : ''}
      ${deathActive(state) ? `<label>受取人（死亡事案）<select data-path="payments.${i}.heir" data-rerender="1">${opt('', '被相続人の分（相続分で分ける）', p.heir || '')}${state.death.heirs.map((h) => opt(h.key, `${h.name || h.key}だけ（${['pension', 'pension_izoku', 'rosai_izoku'].includes(p.type) ? '受給権者。逸失利益の相続分から控除' : 'その相続人の分から控除'}）`, p.heir || '')).join('')}</select></label>` : ''}
      ${p.type === 'nini' ? `<label>共通書式の欄<select data-path="payments.${i}.niniKind">${opt('treatment', '任意保険金（治療費）', p.niniKind)}${opt('other', '任意保険金（その他）', p.niniKind)}</select></label>` : ''}
      ${PAY_HINT[p.type] && state.payments.findIndex((q) => q.type === p.type) === i ? `<p class="hint">${PAY_HINT[p.type]}</p>` : ''}
      <div class="row-end"><input data-path="payments.${i}.note" value="${esc(p.note)}" placeholder="メモ" aria-label="メモ"><button class="x" data-act="delPayment" data-i="${i}" aria-label="この支払を消す">×</button></div>
      </div>`;
    }).join('')}
    <button class="btn" data-act="addPayment">＋ 支払・給付を足す</button>
    <p class="hint">将来の年金等は、口頭弁論終結時までに支給が確定した分だけを入れます（最大判平成5年3月24日）。遺族年金は受給権者の分だけです（最判昭和50年10月24日）。</p>
  </section>`;
}

function secJinsho() {
  const b = state.basic;
  return `<section class="card">
    <h2>人身傷害保険</h2>
    <div class="grid2">
      <label>人傷の保険金額（超えた支払は自賠責の立替払として扱う。空欄可）<input data-path="basic.jinshoLimit" inputmode="numeric" class="num" value="${esc(b.jinshoLimit)}"></label>
      <label>裁判基準損害額（空欄なら損害額の合計）<input data-path="basic.jinshoCourtStandard" inputmode="numeric" class="num" value="${esc(b.jinshoCourtStandard)}"></label>
      <label>自賠責の支払基準で支払われるべき額（人傷会社が立替払として自賠責から受けられる額の上限。空欄可）<input data-path="basic.jinshoJibaiStandard" inputmode="numeric" class="num" value="${esc(b.jinshoJibaiStandard)}"></label>
    </div>
    <p class="hint">人傷保険金額は、人傷会社が支払った額のうち人傷保険金として扱う上限です。これを超えて払われた分（人傷一括払で自賠責の分を立て替えた分など）は、自賠責保険金の立替払として全額を控除します（${caseLink('R05-10-16')}）。</p>
    <label class="check"><input type="checkbox" data-path="basic.predispositionClause"${b.predispositionClause ? ' checked' : ''}> 約款に素因減額の定めがある（差額説の基準を素因減額後の損害額にする。最判令和7年7月4日）</label>
  </section>`;
}

function secIssues() {
  const o = state.options;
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
  return `<section class="card">
    <h2>未解決の論点（案を選ぶ）</h2>
    <p class="hint">入れた事例に関係する論点だけを開いています（閉じている論点も、開けば案を選べます）。</p>
    ${[...COMPARABLE, 'U11'].map(issueSelect).join('')}
    <p class="hint">U3（支払原資が足りないとき）は、両案を並べて表示します。U8（人傷会社の求償額）は判例（案B）で計算し、原審の考え方（案A）を参考に並べます。U4・U5・U7 の扱いは結果の「論点の一覧」にあります。</p>
  </section>`;
}

function secMethod() {
  const o = state.options;
  return `<section class="card">
    <h2>計算方法</h2>
    <label>自賠責の充当（初期値）<select data-path="options.application" data-rerender="1">${Object.entries(APPLICATION_JIBAI).map(([k, v]) => opt(k, v, o.application)).join('')}</select></label>
    <label>任意保険の内払の充当（初期値）<select data-path="options.applicationNini" data-rerender="1">${Object.entries(APPLICATION).map(([k, v]) => opt(k, v, o.applicationNini)).join('')}</select></label>
    <p class="hint">自賠責の支払の充当について、判例は「法定充当」です。自賠責保険金は、支払時の元本と遅延損害金の全部を消滅させるに足りないときは、まず事故日から支払日までの遅延損害金に充当されます（${caseLink('H16-12-20')}。判決当時の民法491条1項、現行の民法489条1項）。「元本充当＋確定遅延損害金」と「元本充当＋遅延損害金を請求しない」は、判例の充当方法ではありません。このうち後者を初期値にしています（共通書式での実務の扱いに合わせたもの。共通書式は自賠責の支払を元本から引く式になっています）。判例どおりに計算するときは「法定充当」を選んでください（設例・判例の再現は、設例「自賠責の被害者請求・充当の方法による違い」を除き、法定充当で計算しています）。任意保険の内払は、元本に充当し、その部分の遅延損害金を免除する黙示の合意を認める扱いを初期値にしています（最判平成22年9月13日の事案では、この合意が前提とされています）。合意があったかどうかは事実認定の問題なので、法定充当に切り替えられます。支払ごとにも選べます。</p>
    <label>遅延損害金の日数の数え方<select data-path="options.dayCount">${Object.entries(DAYCOUNT).map(([k, v]) => opt(k, v, o.dayCount)).join('')}</select></label>
    <label>素因減額・過失相殺の円未満<select data-path="options.rounding">${opt('round', '四捨五入', o.rounding)}${opt('floor', '切り捨て', o.rounding)}</select></label>
    <div class="grid2">
      <label>弁護士費用<select data-path="options.attorneyMode" data-rerender="1">${opt('none', '計上しない', o.attorneyMode)}${opt('rate', '残元本 × 割合', o.attorneyMode)}${opt('amount', '金額を入れる', o.attorneyMode)}</select></label>
      ${o.attorneyMode === 'rate' ? `<label>割合（%）<input data-path="options.attorneyPercent" inputmode="decimal" value="${esc(o.attorneyPercent)}"></label>` : ''}
      ${o.attorneyMode === 'amount' ? `<label>金額（円）<input data-path="options.attorneyAmount" inputmode="numeric" class="num" value="${esc(o.attorneyAmount)}"></label>` : ''}
    </div>
    <p class="hint">弁護士費用の遅延損害金は事故日から発生します（最判昭和58年9月6日）。</p>
  </section>`;
}

function secRecovery() {
  const rc = state.recovery;
  return `<section class="card">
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

function secListMain() {
  return `<section class="card">
    <h2>損害額一覧表を保存する</h2>
    <p class="hint">入力と計算の結果を、このアプリ独自の体裁の一覧表（Excel）で保存します。項目と並びは裁判所公表の共通書式に合わせています。共通書式そのものに書き込むときは「共通書式に沿った入力・書き出し」の画面を使います。</p>
    <p class="btns"><button type="button" class="btn" data-act="listView" data-mode="dialog">画面で見る（この画面の上に開く）</button><button type="button" class="btn" data-act="listView" data-mode="window">画面で見る（別のウィンドウ）</button><button type="button" class="btn light2" data-act="listExport">Excel で保存する</button></p>
    <div id="list-msg"></div>
  </section>`;
}

function secKyotsuTop() {
  const on = state.detail.enabled;
  return `<section class="card">
    <h2>共通書式に沿った入力・書き出し</h2>
    <p class="hint">裁判所が公表している共通書式（交通事故訴訟の「事案の概要」「損害額一覧表」「治療費等集計表」）と同じ項目で入れ、共通書式の Excel に書き出します。事故日・過失割合・素因減額・既払金・論点の案は「計算」の画面で入れます。</p>
    <nav class="jump"><a href="#k-case">事案の概要</a><a href="#k-bills">治療費等</a><a href="#k-active">積極損害</a><a href="#k-passive">休業損害・逸失利益</a><a href="#k-solatium">慰謝料</a><a href="#k-property">物損</a><a href="#k-export">一覧表・共通書式の保存</a></nav>
    ${opp ? secOppSummary() : ''}
    ${on ? '<p class="msg ok">ここで入れた損害を計算に使っています。ここに入力がない費目は、「計算」の画面の「費目ごとの金額」を使います。</p>' : '<div class="msg warn">ここで入れた損害は、まだ計算に使っていません（計算は「計算」の画面の「費目ごとの金額」によっています）。<p><button type="button" class="btn" data-act="useDetail">ここで入れた損害を計算に使う</button></p></div>'}
  </section>`;
}

// ---------- 物損（共通書式の物的損害の欄） ----------
function secProperty() {
  const pr = state.property, u13 = state.options.U13 || 'A';
  const pc = propertyOf(state);
  // 車両保険の対象の印（印を付け外ししていなければ U13 の案による）
  const cover = (path, key) => {
    const flag = getPath(path);
    const on = flag === 'yes' ? true : flag === 'no' ? false : defaultCover(key, u13);
    return `<label class="check inline" title="${flag ? '手で変えた印' : `論点 U13 案${u13}による`}"><input type="checkbox" data-path="${path}" data-cover="1" data-rerender="1"${on ? ' checked' : ''}> 対象${flag ? '' : '<span class="sm">（案）</span>'}</label>`;
  };
  const tx = (path, ph = '') => inp(path, ` aria-label="理由等"${ph ? ` placeholder="${esc(ph)}"` : ''}`);
  const ev = (path) => inp(path, ' aria-label="証拠"');
  const row = (label, amountHtml, base, key, ph = '') => `<tr><th>${label}</th><td class="n">${amountHtml}</td><td>${tx(`property.${base}.reason`, ph)}</td><td class="w5">${ev(`property.${base}.evidence`)}</td><td>${cover(`property.${base}.cover`, key)}</td></tr>`;
  const dt = (base, label) => `<span class="inl">${numIn(`property.${base}.daily`, `${label}の日額`, ' placeholder="日額"')}×${numIn(`property.${base}.days`, `${label}の日数`, ' placeholder="日数"')}</span>${calc(`prop.${base}`)}`;
  const negBase = state.basic.negligencePercent || '0';
  const tl = pr.totalLoss;
  return `<section class="card" id="k-property">
    <h2>物損</h2>
    <p class="hint">共通書式の「損害額一覧表」の物的損害の欄（76〜105 行）に書き出します。人身損害とは別に計算します（遅延損害金・充当の計算はしません）。</p>
    ${pr.enabled ? '<p class="msg ok">ここで入れた物損を計算に使っています。ここに入力がない費目は、「計算」の画面の「物損（費目ごと）」を使います。過失割合・車両保険金・既払金・弁護士費用は、「計算」の画面と共通です。</p>' : '<div class="msg warn">ここで入れた物損の損害は、まだ計算に使っていません（計算は「計算」の画面の「物損（費目ごと）」によっています。過失割合・車両保険金・既払金・弁護士費用は共通です）。<p><button type="button" class="btn" data-act="usePropDetail">ここで入れた物損を計算に使う</button></p></div>'}
    <div class="grid2">
      <label>過失割合（%。物損）<input data-path="property.negligencePercent" inputmode="decimal" value="${esc(pr.negligencePercent)}" placeholder="空欄なら「計算」の画面の過失割合（${esc(negBase)}%）"></label>
    </div>
    <h3 class="sub">経済的全損</h3>
    <div class="grid2">
      <label>判定${sel('property.totalLoss.mode', Object.entries(TOTAL_LOSS_MODES), '経済的全損の判定', ' data-rerender="1"')}</label>
      <label>車両時価額（円）${numIn('property.totalLoss.market', '車両時価額', ' data-rerender="1"')}</label>
      <label>買替諸費用（円。登録手続関係費等）${numIn('property.totalLoss.buyCost', '買替諸費用', ' data-rerender="1"')}</label>
      <label>事故車の売却代金（円。空欄可）${numIn('property.totalLoss.salvage', '事故車の売却代金')}</label>
    </div>
    <p class="hint wrap">${calc('prop.judge')}</p>
    <h3 class="sub">損害</h3>
    <div class="scroll"><table class="rows grid fixed"><thead><tr><th>項目</th><th>金額</th><th>理由等</th><th>証拠</th><th>車両保険</th></tr></thead><tbody>
      ${row('車両修理費', `${numIn('property.repair.amount', '車両修理費', ' data-rerender="1"')}${calc('prop.repair')}`, 'repair', 'repair')}
      ${pc.judge.totalLoss ? `<tr><th>買換差額</th><td class="n">${calc('prop.totalLoss')}</td><td>${tx('property.totalLoss.reason', '空欄なら「車両時価額−売却代金」')}</td><td class="w5">${ev('property.totalLoss.evidence')}</td><td>${cover('property.totalLoss.cover', 'totalLoss')}</td></tr>
      <tr><th>登録手続関係費</th><td class="n">${calc('prop.buyCost')}</td><td class="sm" colspan="2">上の買替諸費用</td><td>${cover('property.totalLoss.buyCover', 'buyCost')}</td></tr>` : ''}
      ${row('レッカー費用', numIn('property.tow.amount', 'レッカー費用'), 'tow', 'tow')}
      ${row('代車費用', dt('rental', '代車費用'), 'rental', 'rental', '空欄なら「日額×日数」')}
      ${row('評価損', `<span class="inl">修理費×${numIn('property.hyoka.percent', '評価損の割合', ' placeholder="%"')}%</span> または ${numIn('property.hyoka.amount', '評価損の金額', ' placeholder="金額"')}${calc('prop.hyoka')}`, 'hyoka', 'hyoka', '空欄なら「修理費×割合」')}
      ${row('休車損', dt('kyusha', '休車損'), 'kyusha', 'kyusha', '空欄なら「日額×日数」')}
    </tbody></table></div>
    <h4 class="sub2">その他（自由に入れる）</h4>
    ${rowsTable('property.extra', [
      { key: 'label', label: '項目' }, { key: 'amount', label: '金額', type: 'num' }, { key: 'reason', label: '理由等' }, { key: 'evidence', label: '証拠', w: 5 },
    ], { max: PROP_FREE_ROWS, add: '行を足す' })}
    ${pr.extra.length ? `<p class="hint">その他の行の車両保険の対象：${pr.extra.map((x, i) => `${esc(x.label || `行${i + 1}`)} ${cover(`property.extra.${i}.cover`, 'extra')}`).join('　')}</p>` : ''}
    <p class="hint">車両修理費・レッカー費用・代車費用は共通書式の決まった行（78〜80 行）、買換差額・登録手続関係費・評価損・休車損・その他は空き行（81〜88 行、${PROP_FREE_ROWS} 行まで）に、金額のあるものだけを順に書きます。経済的全損は、修理費が車両時価額と買替諸費用の合計を超えるときです（${caseLink('TC-H29-10-19')}は、時価額と買替諸費用の合計を車両損害としています）。</p>
    <h3 class="sub">車両保険金（自分の車両保険から受けたもの）</h3>
    <div class="grid2">
      <label>保険金の支払額（円）${numIn('property.insurance.paid', '車両保険金の支払額', ' data-rerender="1"')}</label>
      <label>免責額（円。記載用）${numIn('property.insurance.deductible', '免責額')}</label>
      <label>証拠<input data-path="property.insurance.evidence" value="${esc(pr.insurance.evidence)}"></label>
    </div>
    ${u13Details()}
    <p class="hint wrap">${calc('prop.insurance')}</p>
    <p class="hint">車両保険の対象は、上の表の「車両保険」の印で行ごとに付け外しできます（「（案）」は U13 の案による印）。<button type="button" class="btn small light2" data-act="coverReset">印を案のとおりに戻す</button> 免責額は、差額説の計算のなかで、保険金で填補されない部分として被保険者が優先して回収します（保険法25条1項2号・2項）。案A は${caseLink('TC-H29-10-19')}、案B はその上告審の${caseLink('TK-H30-04-25')}の考え方です。</p>
    <h3 class="sub">相手方の対物賠償保険金など（全額を控除）</h3>
    ${rowsTable('property.paid', [
      { key: 'label', label: '項目', ph: '被告の対物賠償保険金' }, { key: 'amount', label: '金額', type: 'num' }, { key: 'date', label: '支払日', type: 'date' }, { key: 'note', label: 'メモ' },
    ], { max: PROP_PAID_ROWS, add: '既払金を足す' })}
    <div class="grid2"><label>弁護士費用（物損。円）${numIn('property.attorney', '物損の弁護士費用')}</label></div>
    <div class="scroll"><table class="list"><tbody>
      <tr><th>小計</th><td class="n">${calc('prop.subtotal')}</td></tr>
      <tr><th>過失相殺</th><td class="n">${calc('prop.negligence')}</td></tr>
      <tr><th>過失相殺後</th><td class="n">${calc('prop.afterNeg')}</td></tr>
      <tr><th>車両保険金（保険会社が代位する額）</th><td class="n">${calc('prop.subrogation')}</td></tr>
      <tr><th>相手方の保険金など</th><td class="n">${calc('prop.paid')}</td></tr>
      <tr><th>控除後</th><td class="n">${calc('prop.deducted')}</td></tr>
      <tr><th>弁護士費用</th><td class="n">${calc('prop.attorney')}</td></tr>
      <tr class="total"><th>合計</th><td class="n">${calc('prop.total')}</td></tr>
    </tbody></table></div>
    ${oppPropLines()}
  </section>`;
}
// 読み込んだ共通書式の、ほかの欄の物損の主張
function oppPropLines() {
  if (!opp) return '';
  const lines = [];
  for (const x of oppSides()) {
    const p = x.prop;
    if (!p?.hasData) continue;
    lines.push(`<li><span class="who">${esc(x.label)}</span>${p.rows.map((r) => `${esc(r.label)} ${r.amount === null ? '—' : yen(r.amount)}`).join('、')}${p.negligenceRate ? `、過失 ${pct(p.negligenceRate)}` : ''}${p.insurance ? `、車両保険金（充当額） ${yen(p.insurance)}` : ''}、控除後 <b>${yen(p.afterPay)}</b> <button type="button" class="btn small" data-act="oppImport" data-what="property" data-side="${x.side}">物損を取り込む</button></li>`);
  }
  return lines.length ? `<h4 class="sub2">読み込んだ共通書式の物損の主張</h4><ul class="opp">${lines.join('')}</ul>` : '';
}

// ---------- 読み込んだ共通書式（相手方の主張） ----------
function secOppSummary() {
  const sides = oppSides();
  const own = SIDES[state.kyotsu.side];
  const ownHas = opp.sides[state.kyotsu.side]?.hasData;
  const btn = (what, side, label) => `<button type="button" class="btn small" data-act="oppImport" data-what="${what}"${side ? ` data-side="${side}"` : ''}>${esc(label)}</button>`;
  return `<div class="opp-box">
    <h3 class="sub">読み込んだ入力済みの共通書式（${esc(filled?.name || '')}）</h3>
    <p class="hint">${sides.length ? `入力のある欄：${sides.map((x) => esc(x.label)).join('、')}。各項目の入力欄の下に、これらの欄の主張を出しています。` : '自分の欄のほかに入力のある欄はありません。'}自分の欄は「${esc(own.label)}」です（「書き出し」の欄で変えられます）。${ownHas ? `読み込んだファイルの「${esc(own.label)}」の欄にはすでに入力があり、書き出すと上書きします。` : ''}</p>
    <div class="btns">
      ${opp.caseHasData ? btn('case', '', '事案の概要を取り込む') : ''}
      ${opp.heirs?.length ? btn('heirs', '', `相続等一覧表の相続人（${opp.heirs.length}人）を取り込む`) : ''}
      ${sides.map((x) => `${btn('bills', x.side, `${x.label}の治療費等を取り込む`)}${btn('damages', x.side, `${x.label}の損害項目を取り込む`)}${btn('rates', x.side, `${x.label}の素因減額・過失割合・弁護士費用を取り込む`)}${x.payments.length ? btn('payments', x.side, `${x.label}の既払金を取り込む`) : ''}`).join('')}
    </div>
    <div id="opp-table"></div>
  </div>`;
}

// 相手方の主張を行ごとに出す（rows：損害額一覧表の行番号）
function oppLines(rows) {
  if (!opp) return '';
  const set = new Set(rows);
  const lines = [];
  for (const x of oppSides()) {
    const hit = x.rows.filter((r) => set.has(r.row) && (r.amount !== null || r.reason));
    for (const r of hit) lines.push(`<li><span class="who">${esc(x.label)}</span>${esc(r.label)}　<b>${r.amount === null ? '—' : yen(r.amount)}</b>${r.reason ? `　${esc(r.reason)}` : ''}${r.evidence ? `（${esc(r.evidence)}）` : ''}</li>`);
  }
  return lines.length ? `<ul class="opp">${lines.join('')}</ul>` : '';
}
const rowRange = (first, n) => Array.from({ length: n }, (_, i) => first + i);

// 項目ごとの対照表（読み込んだ欄 ／ こちらの入力）
// 対照の列（読み込んだ共通書式の、自分の欄以外で入力のある欄 ＋ 今の入力）を作る
function compareCols(v) {
  let mine = null, skipped = 0;
  let st = state, vv = v;
  if (!vv.ok) {
    // 支払日のない既払金があって計算できないときは、それを除いて仮に計算する（対照表を見るため）
    const dateless = state.payments.filter((p) => !/^\d{4}-\d{2}-\d{2}$/.test(p.date || ''));
    if (dateless.length) {
      st = { ...state, payments: state.payments.filter((p) => !dateless.includes(p)) };
      vv = run(st);
      skipped = dateless.length;
    }
  }
  if (vv.ok && opp) {
    const w = buildWrites(st, vv, { ...state.kyotsu, writeCase: true });
    mine = readKyotsu(applyWrites(opp.sheets, w.cells)).sides[state.kyotsu.side];
  }
  const cols = [...oppSides(), ...(mine ? [{ ...mine, label: `こちらの入力（${SIDES[state.kyotsu.side].label}）`, mine: true }] : [])];
  return { cols, mine, skipped, ok: vv.ok };
}

// 対照表の HTML。withReasons なら金額の下に理由等・証拠も出す（画面で見る一覧表用）
function compareTableHtml(cols, { withReasons = false, cls = 'list opp-table' } = {}) {
  const rowNos = [...new Set(cols.flatMap((c) => c.rows.filter((r) => r.amount !== null || (withReasons && r.reason)).map((r) => r.row)))].sort((a, b) => a - b);
  const labelOf = (row) => cols.map((c) => c.rows.find((r) => r.row === row)?.label).find(Boolean) || '';
  const amt = (n) => (n === null || n === undefined ? '—' : yen(n));
  const cell = (n, r) => `<td class="num">${amt(n)}${withReasons && r && (r.reason || r.evidence) ? `<div class="why">${esc(r.reason)}${r.evidence ? `（${esc(r.evidence)}）` : ''}</div>` : ''}</td>`;
  const pctCell = (n) => `<td class="num">${pct(n)}</td>`;
  const payRows = [...new Set(cols.flatMap((c) => c.pays.map((p) => p.row)))].sort((a, b) => a - b);
  const payLabel = (row) => cols.map((c) => c.pays.find((p) => p.row === row)?.label).find(Boolean) || '';
  const diffOf = (get) => { if (cols.length < 2) return ''; const xs = cols.map(get).filter((x) => x !== null && x !== undefined); return xs.length >= 2 && new Set(xs).size > 1 ? ' class="diff"' : ''; };
  return `<div class="scroll"><table class="${cls}"><thead><tr><th>項目</th>${cols.map((c) => `<th${c.mine ? ' class="mine"' : ''}>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>
    ${rowNos.map((row) => `<tr${diffOf((c) => c.rows.find((r) => r.row === row)?.amount ?? null)}><td>${esc(labelOf(row))}</td>${cols.map((c) => { const r = c.rows.find((x) => x.row === row); return cell(r?.amount ?? null, r); }).join('')}</tr>`).join('')}
    <tr class="total"><th>小計</th>${cols.map((c) => cell(c.subtotal)).join('')}</tr>
    <tr${diffOf((c) => c.predisposition)}><td>素因減額</td>${cols.map((c) => pctCell(c.predisposition)).join('')}</tr>
    <tr${diffOf((c) => c.negligence)}><td>過失割合（被害者）</td>${cols.map((c) => pctCell(c.negligence)).join('')}</tr>
    <tr class="total"><th>過失相殺後</th>${cols.map((c) => cell(c.afterNeg)).join('')}</tr>
    ${payRows.map((row) => `<tr${diffOf((c) => c.pays.find((p) => p.row === row)?.amount ?? null)}><td>${esc(payLabel(row))}</td>${cols.map((c) => { const p = c.pays.find((x) => x.row === row); return cell(p?.amount ?? null, p); }).join('')}</tr>`).join('')}
    <tr class="total"><th>控除後</th>${cols.map((c) => cell(c.afterPay)).join('')}</tr>
    <tr${diffOf((c) => c.attorney)}><td>弁護士費用</td>${cols.map((c) => cell(c.attorney)).join('')}</tr>
    <tr class="total"><th>合計</th>${cols.map((c) => cell(c.total)).join('')}</tr>
  </tbody></table></div>`;
}
const compareNotes = ({ mine, skipped, ok }) => `${mine && skipped ? `<p class="msg warn">支払日のない既払金が ${skipped} 件あるので、「こちらの入力」はそれを除いて仮に計算しています。「計算」の画面で支払日を入れてください。</p>` : ''}
  ${!ok ? '<p class="msg warn">「こちらの入力」は、入力を直すと出ます（「計算」の画面のエラーを確かめてください）。</p>' : ''}
  ${!state.payments.length ? '<p class="msg warn">「こちらの入力」の損害の填補（既払金）は、「計算」の画面の「既払金・保険給付」に入れたものから計算します。まだ入っていません（相手方の欄から取り込むときは「既払金を取り込む」を使ってください）。</p>' : ''}
  <p class="hint">読み込んだ欄の金額は、Excel が保存した計算結果か、入力欄から計算し直した額です。「—」は入力がないか、労災・人傷の自動計算の結果がファイルに保存されていないため分からないものです（Excel で開いて保存し直すと読めます）。「こちらの入力」は保存前の今の入力から計算しています。</p>`;

// 項目ごとの対照表（読み込んだ欄 ／ こちらの入力）
function updateOppTable(v) {
  const el = $('#opp-table');
  if (!el || !opp) return;
  const c = compareCols(v);
  el.innerHTML = c.cols.length ? compareTableHtml(c.cols) + compareNotes(c) : '';
}

// 相手方の入力を取り込む
function importFromOpp(what, side) {
  if (!opp) return;
  const src = side ? opp.sides[side] : null;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const strip = (list) => list.map(({ row, ...rest }) => rest);
  const ask = (msg) => window.confirm(msg);
  const k = state.case, d = state.detail;
  if (what === 'payments') {
    if (state.payments.length && !ask(`今の既払金・保険給付の入力を、${src.label}の「損害の填補等」の欄で置き換えます。よろしいですか。`)) return;
    state.payments = src.payments.map((p) => ({ date: p.date, type: p.type, amount: String(p.amount), application: p.application || '', note: p.note || (p.date ? '' : '支払日を入れてください'), niniKind: p.niniKind || 'other' }));
    Object.assign(state, normalize(state));
    screen = 'main';
    renderForm(); renderResult();
    window.scrollTo(0, 0);
    return;
  }
  if (what === 'heirs') {
    if (state.death.heirs.some((h) => h.name || h.share) && !ask('今の相続人の入力を、読み込んだ共通書式の相続等一覧表の相続人で置き換えます。よろしいですか。')) return;
    state.death.heirs = clone(opp.heirs);
    state.death.enabled = true;
    for (const p of state.payments) p.heir = '';
    renderForm(); renderResult();
    return;
  }
  if (what === 'case') {
    const filled = k.place || k.manner || k.birth || k.treatments.length;
    if (filled && !ask('今の事案の概要の入力を、読み込んだ共通書式の事案の概要で置き換えます。よろしいですか。')) return;
    state.case = { ...k, ...clone(opp.case) };
    if (opp.accidentDate) state.basic.accidentDate = opp.accidentDate;
  } else if (what === 'bills') {
    if ((d.bills.length || d.transport.length) && !ask(`今の治療費等の明細を、${src.label}の入力で置き換えます。よろしいですか。`)) return;
    d.bills = clone(src.detail.bills); d.transport = clone(src.detail.transport);
    d.enabled = true;
  } else if (what === 'damages') {
    const has = d.tsukisoi.length || d.carePast.length || d.careFuture.length || d.medicalOther.length || d.care.length || d.otherActive.length || d.otherPassive.length || d.solatium.length || d.brace.amount || d.hospMisc.daily || d.kyugyo.periods.some((p) => p.daily) || d.ippitsu.periods.some((p) => p.income);
    if (has && !ask(`今の損害項目（積極損害・休業損害・逸失利益・消極損害・慰謝料）の入力を、${src.label}の入力で置き換えます。よろしいですか。`)) return;
    const sd = src.detail;
    for (const key of ['medicalOther', 'care', 'otherActive', 'otherPassive', 'solatium']) d[key] = strip(clone(sd[key]));
    for (const key of ['tsukisoi', 'carePast', 'careFuture']) d[key] = [];
    for (const key of ['brace', 'hospMisc', 'hospCare', 'kyugyo', 'ippitsu']) d[key] = clone(sd[key]);
    d.enabled = true;
  } else if (what === 'property') {
    const pr = state.property;
    const has = pr.repair.amount || pr.totalLoss.market || pr.insurance.paid || pr.extra.length || pr.paid.length;
    if (has && !ask(`今の物損の入力を、${src.label}の入力で置き換えます。よろしいですか。`)) return;
    state.property = { ...clone(src.prop.property), enabled: true };
  } else if (what === 'rates') {
    state.basic.predispositionPercent = src.predisposition ? String(Math.round(src.predisposition * 10000) / 100) : '';
    state.basic.negligencePercent = src.negligence ? String(Math.round(src.negligence * 10000) / 100) : '';
    // 弁護士費用：控除後の額のちょうど 1 割（円未満切捨て）なら割合で、そうでなければ金額で
    if (src.attorney) {
      if (src.afterPay && Math.floor(src.afterPay * 0.1) === src.attorney) Object.assign(state.options, { attorneyMode: 'rate', attorneyPercent: '10' });
      else Object.assign(state.options, { attorneyMode: 'amount', attorneyAmount: String(src.attorney) });
    }
  }
  Object.assign(state, normalize(state));
  renderForm(); renderResult();
}

const COURTS_TERMS = 'https://www.courts.go.jp/outline/index.html';
const KYOTSU_PAGE = 'https://www.courts.go.jp/saiban/syosiki/syosiki_minzi_sosyou_koutu/index.html';
let template = null;          // { name, buf, stored, savedAt } 使う共通書式
let rememberTemplate = true;   // 読み込ませた空の共通書式を、このブラウザに覚えておくか
let templateMsg = '';
let opp = null;               // 読み込んだ入力済みの共通書式の内容（readKyotsu）。{ ...readKyotsu, sheets }
let filled = null;            // 入力済みの共通書式（相手方の主張を見る・書き足すとき）{ name, buf }。ブラウザには覚えない
let exportTarget = 'new';     // 書き出し先：new（空の共通書式に書き込む）／append（入力済みの共通書式に書き足す）
// 相手方（自分の欄以外で入力のある欄）
const oppSides = () => (opp ? Object.values(opp.sides).filter((x) => x.hasData && x.side !== state.kyotsu.side) : []);
let storedTemplate = null;     // このブラウザに覚えている共通書式の名前・日付（{ name, savedAt }）

function secKyotsu() {
  const ky = state.kyotsu;
  return `<section class="card" id="k-export">
    <h2>損害額一覧表（このアプリの書式）を保存する</h2>
    <p class="hint">共通書式を使わずに、このアプリ独自の体裁の一覧表（Excel）を保存します。項目と並びは共通書式に合わせ、各行に共通書式のどの欄に当たるかを書いています。損害の填補は、選んだ見解による充当（遅延損害金・元本）をそのまま示します。シートは「損害額一覧」「治療費等の明細」（共通書式に沿った入力のとき）「計算の明細」です。</p>
    <p class="btns"><button type="button" class="btn" data-act="listView" data-mode="dialog">画面で見る（この画面の上に開く）</button><button type="button" class="btn" data-act="listView" data-mode="window">画面で見る（別のウィンドウ）</button><button type="button" class="btn light2" data-act="listExport">Excel で保存する</button></p>
    <div id="list-msg"></div>
  </section>
  <section class="card">
    <h2>共通書式に書き出す</h2>
    <p class="hint">共通書式（東京地裁・大阪地裁などが公表している「訴状（損害賠償（交通事故による物損・人損））別紙一覧表（共通書式）」の Excel）に、入れた内容を書き込みます。使い方は 2 通りです。</p>
    <ol class="ways">
      <li><b>新しく作る</b>：裁判所ウェブサイトの<a href="${KYOTSU_PAGE}" target="_blank" rel="noopener noreferrer">「民事訴訟（交通事件）で使う書式」</a>からダウンロードした空の共通書式（R8.5.14版で確かめています）に書き込みます。空の共通書式は、一度読み込ませればこのブラウザに覚えておけます。</li>
      <li><b>入力済みのものに書き足す</b>：相手方などが入力した共通書式を読み込ませると、その主張をこの画面の各項目の下と対照表に出し、書き出すときは同じファイルの自分の欄に書き足します（相手方の欄はそのまま残ります）。入力済みの共通書式はこのブラウザに覚えません。</li>
    </ol>
    <div class="msg info"><strong>空の共通書式を読み込ませていただく理由</strong>：裁判所ウェブサイトの掲載情報は著作権の保護の対象で、著作権法上認められている利用のほかはできず、裁判所に無断で改変することもできないとされています（<a href="${COURTS_TERMS}" target="_blank" rel="noopener noreferrer">裁判所ウェブサイト「このサイトについて」</a>）。共通書式をこのアプリに入れて配ったり、アプリの側で書き換えた共通書式を配ったりすることは、この範囲を超えるおそれがあるので、このアプリは共通書式を同梱していません。お手数ですが、利用される方ご自身でダウンロードした共通書式を、一度読み込ませてください。共通書式がなくても、上の「損害額一覧表（このアプリの書式）」は保存できます。</div>
    <div class="slots">
      <div class="slot">
        <h3 class="sub">1 空の共通書式（新しく作るとき）</h3>
        ${template ? `<p class="msg ok">${template.stored ? `このブラウザに覚えています：${esc(template.name)}（${esc(template.savedAt)} に読み込み）` : `読み込み済み：${esc(template.name)}（このページを開いている間だけ）`}</p>` : '<p class="hint">まだ読み込んでいません。</p>'}
        <label>${template ? '別の空の共通書式を読み込む' : '空の共通書式（.xlsx）を読み込む'}<input type="file" id="kyotsu-file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
        ${templateStoreAvailable() ? `<label class="check"><input type="checkbox" id="kyotsu-remember"${rememberTemplate ? ' checked' : ''}> このブラウザに覚えておき、次からは読み込ませなくても使う（入力欄が空の共通書式だけを覚えます。入力した事件の情報は保存しません）</label>` : ''}
        ${storedTemplate ? `<p><button type="button" class="btn light2 small" data-act="forgetTemplate">このブラウザに覚えている共通書式（${esc(storedTemplate.name)}）を消す</button></p>` : ''}
      </div>
      <div class="slot">
        <h3 class="sub">2 入力済みの共通書式（相手方の主張を見る・書き足すとき）</h3>
        ${filled ? `<p class="msg ok">読み込み済み：${esc(filled.name)}（入力のある欄：${Object.values(opp.sides).filter((x) => x.hasData).map((x) => esc(x.label)).join('、') || 'なし'}。このページを開いている間だけ）</p>` : '<p class="hint">読み込んでいません。</p>'}
        <label>${filled ? '別の入力済みの共通書式を読み込む' : '入力済みの共通書式（.xlsx）を読み込む'}<input type="file" id="kyotsu-filled" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
        ${filled ? '<p><button type="button" class="btn light2 small" data-act="closeFilled">読み込んだ入力済みの共通書式を閉じる</button></p>' : ''}
      </div>
    </div>
    ${templateMsg ? `<div class="msg warn">${esc(templateMsg)}</div>` : ''}
    <h3 class="sub">書き出し</h3>
    <div class="target">
      <label class="check"><input type="radio" name="kyotsu-target" value="new"${exportTarget === 'new' ? ' checked' : ''}${template ? '' : ' disabled'}> 新しく作る（1 の空の共通書式に書き込む）${template ? '' : '：先に 1 を読み込ませてください'}</label>
      <label class="check"><input type="radio" name="kyotsu-target" value="append"${exportTarget === 'append' ? ' checked' : ''}${filled ? '' : ' disabled'}> 書き足す（2 の入力済みの共通書式の自分の欄に書き込む）${filled ? '' : '：先に 2 を読み込ませてください'}</label>
    </div>
    <label>書き込む欄（自分の欄）${sel('kyotsu.side', Object.entries(SIDES).map(([k, s2]) => [k, s2.label]), '書き込む欄', ' data-rerender="1"')}</label>
    <label class="check"><input type="checkbox" data-path="kyotsu.override" data-rerender="1"${ky.override ? ' checked' : ''}> 既払金・保険給付の充当額を、このアプリで選んだ見解で書き込む（共通書式の自動計算・固定された充当関係を上書きする）</label>
    <label class="check"><input type="checkbox" data-path="kyotsu.remarks"${ky.remarks ? ' checked' : ''}${ky.override ? '' : ' disabled'}> その旨と、充当の内訳（遅延損害金・元本）を${esc(SIDES[ky.side]?.reasonLabel || '理由等')}の欄に書く</label>
    <label class="check"><input type="checkbox" data-path="kyotsu.writeCase"${ky.writeCase ? ' checked' : ''}> 「事案の概要」のシートにも書き込む${exportTarget === 'append' && opp?.caseHasData ? '（読み込んだファイルの事案の概要は入力済みです。書き込むと上書きします）' : ''}</label>
    <p><button type="button" class="btn" data-act="kyotsuExport"${(exportTarget === 'append' ? filled : template) ? '' : ' disabled'}>${exportTarget === 'append' ? `「${esc(filled?.name || '')}」の${esc(SIDES[ky.side].label)}の欄に書き足して保存する` : `空の共通書式の${esc(SIDES[ky.side].label)}の欄に書き込んで保存する`}</button></p>
    <div id="kyotsu-msg"></div>
  </section>
  <section class="card">
    <h2>書き込む内容</h2>
    <div id="kyotsu-preview"></div>
    <p class="hint">共通書式は、労災保険金等を過失相殺後の損害額から控除し（療養費に通院交通費・入院雑費等を含めた費目拘束）、人傷保険金を裁判基準差額説で充当する式が組まれており、自賠責・任意保険の支払は元本から控除する形です。上の欄を選ぶと、これらの欄にアプリの計算した充当額（元本に充てた額）を直接書き込むので、選んだ見解（U1・U2・U9・U10、法定充当か元本充当か等）が反映され、「控除後」の額がアプリの残元本と同じになります。</p>
  </section>`;
}

// 計算で出す値（入力欄の横に出す）
function calcValues() {
  const k = state.case, d = state.detail;
  const c = computeDetail(d, k, { accidentDate: state.basic.accidentDate, rate: rateOf(state) ?? 0 });
  const m = { fixedAge: c.fixedAge === null ? '（生年月日と症状固定日を入れてください）' : `${c.fixedAge}歳`, 'detail.total': yen(c.total) };
  for (const [key, v] of Object.entries(c.items)) m[`item.${key}`] = yen(v);
  const bd = [...visitDays(d).values()];
  m['bills.total'] = yen(c.items.bills);
  m['bills.in'] = `${bd.reduce((s, e) => s + e.inDays, 0)}日`;
  m['bills.out'] = `${bd.reduce((s, e) => s + e.outDays, 0)}日`;
  c.transportRows.forEach((t, i) => { m[`tr.${i}.amount`] = `${yen(t.amount)}（${t.daysUsed}日）`; });
  for (const key of ['hospMisc', 'hospCare']) m[key] = c[key].amount ? `＝ ${yen(c[key].amount)}（${c[key].days}日）` : '';
  c.kPeriods.forEach((p, i) => {
    const kp = d.kyugyo.periods[i];
    m[`ky.${i}.start`] = p.start && (kp.end || kp.daily || kp.days) ? wareki(p.start) : '';
    m[`ky.${i}.days`] = d.kyugyo.periods[i].mode === '休業期間' && p.days ? `${p.days}日` : '';
    m[`ky.${i}.amount`] = p.amount ? yen(p.amount) : '';
  });
  c.tsukisoi.forEach((x, i) => { m[`ts.${i}.amount`] = x.amount ? `${yen(x.amount)}（${x.days}日）` : ''; });
  c.carePast.forEach((x, i) => { m[`cp.${i}.amount`] = x.amount ? `${yen(x.amount)}${x.unit !== '実費' ? `（${x.count}${x.unit === '日額' ? '日' : 'か月'}）` : ''}` : ''; });
  c.careFuture.forEach((x, i) => {
    m[`cf.${i}.start`] = x.startAge !== null ? `${x.startAge}歳${x.endAge !== null ? `〜${x.endAge}歳` : ''}` : '';
    m[`cf.${i}.coef`] = x.coef ? x.coef.toFixed(4) : '';
    m[`cf.${i}.amount`] = x.amount ? yen(x.amount) : '';
  });
  c.iPeriods.forEach((p, i) => {
    const used = d.ippitsu.periods[i].endAge !== '';
    m[`ip.${i}.start`] = used && p.startAge !== null ? `${p.startAge}歳` : '';
    m[`ip.${i}.coef`] = used && p.coef ? p.coef.toFixed(4) : '';
    m[`ip.${i}.amount`] = p.amount ? yen(p.amount) : '';
  });
  // 物損
  const pc = propertyOf(state), j = pc.judge;
  const rowOf = (key) => pc.rows.find((r) => r.key === key);
  m['prop.judge'] = j.decided === 'none' ? '車両時価額を入れると、経済的全損かどうかを判定します。'
    : `${j.totalLoss ? '経済的全損' : '修理費による'}（修理費 ${yen(j.repair)}${j.decided === 'auto' ? ` ${j.totalLoss ? '＞' : '≦'} 車両時価額 ${yen(j.market)}＋買替諸費用 ${yen(j.buyCost)} ＝ ${yen(j.threshold)}` : '。判定を手で選んでいます'}）`;
  m['prop.repair'] = j.totalLoss && j.repair ? '経済的全損のため計上しない' : '';
  m['prop.totalLoss'] = rowOf('totalLoss') ? yen(rowOf('totalLoss').amount) : '';
  m['prop.buyCost'] = rowOf('buyCost') ? yen(rowOf('buyCost').amount) : '—';
  for (const key of ['rental', 'kyusha', 'hyoka']) { const r = rowOf(key); m[`prop.${key}`] = r && r.amount ? `＝ ${yen(r.amount)}` : ''; }
  m['prop.subtotal'] = yen(pc.subtotal);
  m['prop.negligence'] = `${pc.negligence ? `−${yen(pc.negligence)}` : yen(0)}（${pc.ratePercent}%）`;
  m['prop.afterNeg'] = yen(pc.afterNeg);
  m['prop.subrogation'] = pc.insurance.paid ? `−${yen(pc.insurance.subrogation)}（支払額 ${yen(pc.insurance.paid)}）` : '—';
  m['prop.paid'] = pc.paidTotal ? `−${yen(pc.paidTotal)}` : '—';
  m['prop.deducted'] = yen(pc.deducted);
  m['prop.attorney'] = pc.attorney ? yen(pc.attorney) : '—';
  m['prop.total'] = yen(pc.total);
  m['prop.insurance'] = pc.insurance.paid ? `${insuranceText(pc)}。被保険者が加害者に請求できるのは、対応する損害の過失相殺後の額 ${yen(pc.insurance.coveredAfter)} のうち ${yen(pc.insurance.coveredAfter - pc.insurance.subrogation)} です。${pc.notes.filter((t) => t.includes('車両保険')).join('')}` : '';
  return m;
}
function updateCalc() {
  const els = document.querySelectorAll('[data-calc]');
  if (!els.length) return;
  const m = calcValues();
  for (const el of els) el.textContent = m[el.dataset.calc] ?? '';
}

// 共通書式の画面：書き込む内容の確認
function updateKyotsuPreview(v) {
  updateOppTable(v);
  const el = $('#kyotsu-preview');
  if (!el) return;
  if (!v.ok) { el.innerHTML = '<p class="hint">入力を直すと、ここに書き込む内容が出ます。</p>'; return; }
  const w = buildWrites(state, v, { ...state.kyotsu, today: todayIso() });
  // 読み込んだ共通書式の、全員で共通の欄（項目名・医療機関・事案の概要）を書き換えるものを示す
  const conflicts = [];
  if (opp) {
    const shared = { [SHEETS.damages]: /^E\d+$/, [SHEETS.bills]: /^[DEFG]\d+$/, [SHEETS.case]: /./ };
    for (const [sheet, list] of Object.entries(w.cells)) for (const x of list) {
      if (!shared[sheet]?.test(x.cell)) continue;
      const cur = opp.sheets[sheet]?.[x.cell];
      if (cur && !cur.f && cur.v !== null && cur.v !== '' && String(cur.v) !== String(x.value)) conflicts.push(`${sheet}!${x.cell}：「${cur.v}」→「${x.value}」`);
    }
  }
  const fmt = (x) => (typeof x === 'number' ? x.toLocaleString('ja-JP', { maximumFractionDigits: 6 }) : x);
  el.innerHTML = `${conflicts.length ? `<div class="msg warn">読み込んだ共通書式の、全員で共通の欄（項目名・医療機関・日数・事案の概要）を書き換えるものがあります（${conflicts.length}件）。相手方の行と食い違わないか確かめてください。<ul class="refs">${conflicts.slice(0, 8).map((t) => `<li>${esc(t)}</li>`).join('')}${conflicts.length > 8 ? '<li>…</li>' : ''}</ul></div>` : ''}
  <ul class="refs">${w.notes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
  ${Object.entries(w.cells).filter(([, list]) => list.length).map(([sheet, list]) => `<details><summary>${esc(sheet)}（${list.length} セル）</summary><div class="scroll"><table class="list"><thead><tr><th>セル</th><th>書き込む値</th></tr></thead><tbody>${list.map((x) => `<tr><td>${esc(x.cell)}</td><td>${esc(fmt(x.value))}</td></tr>`).join('')}</tbody></table></div></details>`).join('')}
  <p class="hint">日付は Excel の日付の値（シリアル値）で書き込みます。共通書式の数式は、Excel で開いたときに計算し直されます。</p>`;
}
const todayIso = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };

// 共通書式を読み込ませたとき：シートを確かめ、入力欄が空なら（選んでいれば）このブラウザに覚える
// 共通書式を読み込ませたとき：空の共通書式なら（選んでいれば）このブラウザに覚えて新しく作るときに使い、
// 入力済みのものなら各欄の主張を読んで、相手方の主張を見る・書き足すときに使う。どちらの欄から読み込ませても、中身で振り分ける
async function onTemplateFile(f, slot) {
  templateMsg = '';
  try {
    const buf = await f.arrayBuffer();
    const c = await checkTemplate(window.JSZip, buf);
    if (!c.ok) { templateMsg = c.message; renderForm(); return; }
    if (c.blank) {
      template = { name: f.name, buf, stored: false };
      if (rememberTemplate && templateStoreAvailable()) { await saveTemplate(f.name, buf); template = { ...template, stored: true, savedAt: todayIso() }; storedTemplate = { name: f.name, savedAt: todayIso() }; }
      if (slot === 'filled') templateMsg = `「${f.name}」は入力欄が空の共通書式なので、新しく作るときの共通書式として読み込みました。`;
      exportTarget = filled ? exportTarget : 'new';
    } else {
      filled = { name: f.name, buf };
      const sheets = await readSheets(window.JSZip, buf, READ_SHEETS);
      opp = { ...readKyotsu(sheets), sheets };
      if (opp.caseHasData && state.kyotsu.writeCase) state.kyotsu.writeCase = false;
      exportTarget = 'append';
      if (slot === 'blank') templateMsg = `「${f.name}」は入力済みの共通書式なので、相手方の主張を見る・書き足すためのファイルとして読み込みました（このブラウザには覚えません）。`;
    }
  } catch (err) {
    templateMsg = `読み込めませんでした：${err.message}`;
  }
  renderForm(); renderResult();
}

// アプリ独自の損害額一覧表を画面で見る（mode：dialog＝この画面の上に開く／window＝別のウィンドウ）
function showList(mode) {
  const msg = $('#list-msg');
  const say = (cls, text) => { if (msg) msg.innerHTML = `<div class="msg ${cls}">${esc(text)}</div>`; };
  const v = run(state);
  if (!v.ok && !opp) return say('err', `入力を直してください：${v.errors.join(' ')}`);
  // 入力済みの共通書式を読み込んでいるときは、読み込んだ欄と今の入力（保存前）を並べた対照表を先頭に出す
  const c = opp ? compareCols(v) : null;
  const compare = c && c.cols.length > 1 ? `<section class="lv-sheet"><h2>主張の対照（読み込んだ「${esc(filled?.name || '')}」と、今の入力）</h2>${compareTableHtml(c.cols, { withReasons: true, cls: 'lv lv-compare' })}${compareNotes(c)}</section>` : '';
  const body = compare + (v.ok ? listHtml(buildListSheets(state, v, { today: todayIso() })) : `<p class="msg warn">入力に誤りがあるため、このアプリの書式の一覧表は出していません（${esc(v.errors.join(' '))}）。</p>`);
  const head = `<p class="lv-meta">損害額一覧表（hokendaii で作成。${esc(wareki(todayIso()))}時点の入力による）。項目と並びは裁判所公表の共通書式に合わせていますが、共通書式そのものではありません。</p>`;
  if (mode === 'window') {
    // 同じ出所の空のウィンドウに、この画面の CSS を読ませて表を書く（スクリプトは使わない。通信もしない）
    const w = window.open('', 'hokendaii-list');
    if (!w) return say('err', 'ウィンドウを開けませんでした（ポップアップを止める設定になっていないか確かめてください）。「この画面の上に開く」を使うこともできます。');
    const doc = w.document;
    doc.open(); doc.write('<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><title>損害額一覧表 - hokendaii</title></head><body class="lv-window"></body></html>'); doc.close();
    const link = doc.createElement('link'); link.rel = 'stylesheet'; link.href = new URL('css/app.css', location.href).href; doc.head.appendChild(link);
    doc.body.innerHTML = `<main class="lv-page">${head}${body}<p class="lv-meta">印刷は、ブラウザの印刷（Ctrl＋P／⌘＋P）を使ってください。入力を変えたときは、元の画面でもう一度「別のウィンドウ」を押すと書き直します。</p></main>`;
    w.focus();
    say('ok', '別のウィンドウに一覧表を開きました。');
    return;
  }
  let dlg = $('#list-dialog');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'list-dialog'; dlg.className = 'lv-dialog'; document.body.appendChild(dlg); dlg.addEventListener('click', onClick); }
  dlg.innerHTML = `<div class="lv-bar"><strong>損害額一覧表</strong><button type="button" class="btn small" data-act="closeListDialog">閉じる</button></div><div class="lv-page">${head}${body}</div>`;
  dlg.showModal();
  if (msg) msg.innerHTML = '';
}

// アプリ独自の損害額一覧表を保存する
async function exportList() {
  const msg = $('#list-msg');
  const say = (cls, text) => { if (msg) msg.innerHTML = `<div class="msg ${cls}">${esc(text)}</div>`; };
  try {
    if (!window.JSZip) return say('err', 'Excel を扱う部品（JSZip）を読み込めませんでした。ページを読み込み直してください。');
    const v = run(state);
    if (!v.ok) return say('err', `入力を直してください：${v.errors.join(' ')}`);
    const out = await buildWorkbook(window.JSZip, buildListSheets(state, v, { today: todayIso() }));
    downloadBlob(`損害額一覧表_hokendaii_${stamp()}.xlsx`, new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    say('ok', '一覧表を保存しました。');
  } catch (err) {
    say('err', `保存できませんでした：${err.message}`);
  }
}

async function exportKyotsu() {
  const msg = $('#kyotsu-msg');
  const say = (cls, text) => { if (msg) msg.innerHTML = `<div class="msg ${cls}">${esc(text)}</div>`; };
  try {
    const target = exportTarget === 'append' ? filled : template;
    if (!target) return say('err', exportTarget === 'append' ? '入力済みの共通書式を読み込んでください。' : '空の共通書式を読み込んでください。');
    if (!window.JSZip) return say('err', 'Excel を扱う部品（JSZip）を読み込めませんでした。ページを読み込み直してください。');
    const v = run(state);
    if (!v.ok) return say('err', `入力を直してください：${v.errors.join(' ')}`);
    const w = buildWrites(state, v, { ...state.kyotsu, today: todayIso() });
    const out = await fillWorkbook(window.JSZip, target.buf, w.cells);
    const base = target.name.replace(/\.xlsx$/i, '');
    downloadBlob(`${base}_hokendaii_${stamp()}.xlsx`, new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    say('ok', `${exportTarget === 'append' ? `「${target.name}」の` : '空の共通書式の'}${SIDES[state.kyotsu.side].label}の欄に書き込んだ共通書式を保存しました（読み込んだファイルそのものは変わりません）。Excel で開いて確かめてください。`);
  } catch (err) {
    say('err', `書き込めませんでした：${err.message}`);
  }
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

// 図を並べる（その事例で描けない図は除き、番号を詰める）
const figures = (list) => `<div class="charts">${list.filter(([, svg]) => svg).map(([cap, svg], i) => `<figure><figcaption>${i + 1} ${esc(cap)}</figcaption>${svg}</figure>`).join('')}</div>`;

// 結果の欄の物損（入力があるとき）
function propertyResult() {
  if (!propertyInUse(state)) return '';
  const pc = propertyOf(state);
  const row = (label, n, cls = '') => `<tr${cls ? ` class="${cls}"` : ''}><th>${esc(label)}</th><td class="num">${n}</td></tr>`;
  return `<h2 class="part">物損</h2><table class="list"><tbody>
    ${row('損害額', yen(pc.subtotal))}
    ${row(`過失相殺後（過失 ${pc.ratePercent}%）`, yen(pc.afterNeg))}
    ${pc.insurance.paid ? row(`車両保険金 ${yen(pc.insurance.paid)} のうち保険会社が代位する額（U13 案${state.options.U13 || 'A'}）`, `−${yen(pc.insurance.subrogation)}`) : ''}
    ${pc.paidTotal ? row('相手方の保険金など', `−${yen(pc.paidTotal)}`) : ''}
    ${row('控除後', yen(pc.deducted))}
    ${pc.attorney ? row('弁護士費用', yen(pc.attorney)) : ''}
    ${row('物損の請求額', yen(pc.total), 'total')}
  </tbody></table>
  <h3>図</h3>
  ${figures([
    ['損害額から請求額まで', propertyWaterfall(pc)],
    [`車両保険金の充当と代位（裁判基準差額説。対応する損害：${pc.insurance.labels.join('・')}）`, propertyInsuranceChart(pc)],
  ])}
  <p class="hint">物損は人身損害と別に計算しています（遅延損害金は計算していません）。入力と内訳は「共通書式に沿った入力・書き出し」の画面の「物損」にあります。${pc.insurance.paid ? `${esc(insuranceText(pc))}。` : ''}</p>`;
}

function renderResult() {
  syncIssueDetails();
  updateCalc();
  const el = $('#result');
  const v = run(state);
  updateKyotsuPreview(v);
  if (!v.ok) {
    el.innerHTML = `<div class="msg err"><ul>${v.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
    return;
  }
  const r = v.r, input = v.input;
  const unpaid = r.unpaidInterest ?? r.interestArrears;
  const warn = v.warnings.length ? `<div class="msg warn"><ul>${v.warnings.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '';

  const { text: shubun, note: shubunNote } = shubunText(v);

  const typesUsed = [...new Set(input.payments.map((p) => p.type))];
  const caseIds = [...new Set(typesUsed.flatMap((t) => BENEFITS[t]?.cases || []))].sort();
  // 物損で車両保険金があるときは、代位の範囲（差額説・対応する損害）の裁判例も挙げる
  if (propertyInUse(state) && num(state.property.insurance.paid) > 0) for (const id of ['H24-02-20', 'TC-H29-10-19', 'TK-H30-04-25']) if (DATA.cases[id] && !caseIds.includes(id)) caseIds.push(id);

  if (deathActive(state) && state.payments.some((p) => p.heir && ['pension', 'pension_izoku', 'rosai_izoku'].includes(p.type)) && !caseIds.includes('H05-03-24')) caseIds.push('H05-03-24');
  const hasProp = propertyInUse(state);
  const personAny = r.damageTotal > 0 || input.payments.length > 0;
  const issuesAndRefs = `<h3>論点の一覧（この事例に関係するもの）</h3>
  ${issueList(v)}

  <h3>根拠</h3>
  <ul class="refs">${caseIds.map((id) => `<li>${caseLink(id)}${DATA.cases[id].url ? `（${esc([DATA.cases[id].caseNo, DATA.cases[id].reporter].filter(Boolean).join('・'))}）` : ''}：${esc(DATA.cases[id].holding)}</li>`).join('')}</ul>
  <details><summary>条文</summary><ul class="refs">${DATA.statutes.filter((s) => !s.when || (s.when === 'death' && deathActive(state)) || (s.when === 'ownSolatium' && hasOwnSolatium(state))).map((s) => `<li>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.law)}${esc(s.article)}</a>` : `${esc(s.law)}${esc(s.article)}`}：${esc(s.summary)}</li>`).join('')}</ul></details>

  <p class="report noprint"><a class="btn" href="${esc(reportUrl(v))}" target="_blank" rel="noopener noreferrer">この計算の誤りを報告</a>
  <a class="btn light2" href="${REPO}/issues/new?template=proposal.yml" target="_blank" rel="noopener noreferrer">改善を提案</a></p>`;
  // 物損だけの事例（人身損害も既払金もない）は、物損の結果だけを出す
  if (hasProp && !personAny) {
    el.innerHTML = `${warn}${propertyResult()}${issuesAndRefs}`;
    wrapTables(el);
    return;
  }
  el.innerHTML = `${warn}
  ${heirsResult(v)}
  ${hasProp && !v.death ? '<h2 class="part">人損</h2>' : ''}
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
  ${v.death ? '' : `<p class="shubun"><span>被害者の請求額（主文の形）</span>${esc(shubun)}${shubunNote ? `<span>${esc(shubunNote)}</span>` : ''}</p>`}
  ${coPlaintiffs(v)}
  ${(() => { const fm = formulaText(r, input); return `<p class="formula"><span>残元本の計算（${fm.steps.after.length ? '給付の一部を減額の前に控除' : '減額してから控除'}）</span><code>${esc(fm.text)}</code>${fm.exact ? '' : '<span class="sm">端数処理・費目拘束の頭打ち・遅延損害金への充当のため、式の値と一致しないことがあります（残元本は計算エンジンの値）。</span>'}</p>`; })()}
  <p class="hint">利率 ${pct(input.rate)}・日数の数え方「${esc(DAYCOUNT[v.opt.dayCount])}」。社会保険給付は元本との間で調整し、不法行為の時に填補されたものとして扱います（最判平成22年9月13日・最大判平成27年3月4日）。</p>

  <h3>図</h3>
  ${figures([
    ['損害額から残元本まで（控除の順序どおり。「減額前」は過失相殺・素因減額の前に控除する給付）', waterfall(v)],
    ['費目ごとの埋まり方（費目拘束）', byGroup(v)],
    ['求償（代位）の内訳', subrogationChart(v)],
    ['自賠責の枠・支払原資の配分', capChart(v)],
    ['元本の残額の推移（点は支払の処理。不法行為時に填補とされる給付は、直近の清算日までさかのぼって元本を減らします）', timeline(v)],
  ])}

  <h3>支払ごとの処理</h3>
  ${logTable(v)}

  <h3>費目ごと</h3>
  ${groupTable(v)}

  ${subrogationTable(v)}
  ${recoveryTables(v)}
  ${compareTable(v)}

  ${propertyResult()}

  ${hasProp ? '<h2 class="part">共通</h2>' : ''}
  ${issuesAndRefs}`;
  wrapTables(el);
}
// 狭い画面では表を横にスクロールさせる
function wrapTables(el) {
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

// 被害者と人傷会社が共同原告となって加害者に請求する場合の、原告ごとの請求額
function coPlaintiffs(v) {
  if (!v.r.jinsho) return '';
  const list = plaintiffClaims(v, state);
  const ins = list[1];
  const u8 = issueOf('U8'), u11 = issueOf('U11');
  return `<div class="coplaintiffs">
    <h3>原告ごとの請求額（被害者と人身傷害保険会社が共同原告となる場合）</h3>
    <div class="scroll"><table class="list"><thead><tr><th>原告</th><th>請求額</th><th>主文の形</th></tr></thead><tbody>
    ${list.map((x) => `<tr><th>${esc(x.who)}</th><td class="num">${yen(x.amount)}</td><td>${esc(x.text)}${x.note ? `<br><span class="sm">${esc(x.note)}</span>` : ''}</td></tr>`).join('')}
    </tbody></table></div>
    ${v.r.jinsho.jibaiRecovered ? `<label class="inline">人傷会社の請求額の自賠責回収の扱い（U8）<select data-path="options.U8" data-rerender="1">${Object.entries(u8.options).map(([k, l]) => opt(k, `案${k}：${l}`, state.options.U8)).join('')}</select></label>` : ''}
    <p class="hint">人傷会社の請求額は、代位の範囲（裁判基準差額説）${v.r.jinsho.jibaiRecovered ? `から、自賠責から回収した額を引いた額（${caseLink('R08-12-15')}。U8 で原審の考え方に切り替えられます）` : ''}です。遅延損害金の起算日は U11 の案${esc(ins.u11)}（${esc(u11.options[ins.u11])}）によります（「未解決の論点」で切り替えます）。人傷保険金を何回かに分けて払ったときは、裁判基準差額説では後の支払から代位が生じるので、請求額を後の支払から順に割り当て、支払ごとに起算日を分けています。人傷会社の請求額には弁護士費用を含めていません。</p>
  </div>`;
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
    const j = r.jinsho;
    html += `<h3>人身傷害保険会社の代位（求償）</h3><table class="list"><tbody>
      <tr><th>支払った人傷保険金（人傷保険金額の範囲）</th><td class="num">${yen(j.paid)}</td></tr>
      <tr><th>代位の範囲（裁判基準差額説）</th><td class="num">${yen(j.subrogationRange)}</td></tr>
      ${j.excess ? `<tr><th>人傷保険金額を超えて払った額（自賠責保険金の立替払）</th><td class="num">${yen(j.excess)}</td></tr>` : ''}
      ${j.jibaiRetainable != null ? `<tr><th>人傷会社が自賠責から受けた額のうち保持できる額の目安（立替払の額 ＋ 代位の範囲${v.input.jinshoJibaiStandard != null ? '。自賠責基準の額が上限' : ''}）</th><td class="num">${yen(j.jibaiRetainable)}</td></tr>` : ''}
      <tr><th>人傷会社が自賠責から回収した額</th><td class="num">${yen(j.jibaiRecovered)}</td></tr>
      ${j.jibaiOverRecovered ? `<tr><th>目安を超えて回収した額（自賠責保険会社との関係で法律上の原因を欠く額の目安）</th><td class="num">${yen(j.jibaiOverRecovered)}</td></tr>` : ''}
      <tr><th>加害者への求償額（代位の範囲 − 自賠責から回収した額。${caseLink('R08-12-15')}）</th><td class="num">${yen(j.insurerClaim.B)}</td></tr>
      ${j.jibaiRecovered ? `<tr class="sm"><th>参考：自賠責からの回収額を引かない考え方（その事件の原審。最高裁は採らなかった）</th><td class="num">${yen(j.insurerClaim.A)}</td></tr>` : ''}
    </tbody></table>
    ${j.jibaiRetainable != null ? `<p class="hint">人傷保険金額を超えて払った分は自賠責保険金の立替払の性質を有し、人傷会社はこれを払ったことで被害者側の自賠法16条の請求権に代位するので、自賠責から受けた額のうち立替払の額に相当する部分には法律上の原因があり、それを超える分は自賠責保険会社に対する不当利得になるとされた例があります（${caseLink('TK-R07-08-20')}。人傷保険金の 5000万円は全額が被害者の過失分に充てられ代位の範囲がなかった事案）。目安は、これに人傷保険金の代位の範囲（${caseLink('H24-02-20')}・${caseLink('R04-03-24')}）を足した額としています。同判決は、立替払の分は加害者が損益相殺の抗弁として主張立証すべき事柄であるとも述べています。この目安は被害者の請求額と U8 の計算には使いません。</p>` : ''}
    <p class="hint">${j.jibaiRecovered ? `人傷会社が自賠責から受けた額は、被保険者の自賠法16条1項の請求権に代位して受けたもので、これと損害賠償請求権は同一の損害のてん補を目的とするので、人傷会社が代位取得した損害賠償請求権はその額の限度で消滅します。保険法25条2項の被保険者の優先は、保険会社と被保険者の間の相対的なものにとどまり、支払の効力を否定しません（${caseLink('R08-12-15')}）。` : ''}代位の範囲は、人傷保険金と被害者の請求額の合計が裁判基準損害額を超える額です（最判平成24年2月20日・最判平成24年5月29日）。</p>`;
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
    U8: '案B（判例）で計算し、案A（原審）を参考に並べる',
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
  <p class="hint">${DATA.pending.length ? `判決待ちの事件：${DATA.pending.map((p) => `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.caseNo)}</a>（${esc(p.date)}）`).join('、')}（最高裁判所「開廷期日情報」）。` : ''}データの時点：${esc(DATA.asOf)}。</p>`;
}

function reportUrl(v) {
  const o = state.options;
  const target = [
    `種類：${[...new Set(v.input.payments.map((p) => shortLabel(p.type)))].join('・') || 'なし'}`,
    `費目：${[...new Set(v.input.damages.map((d) => GROUPS[d.group]))].join('・')}`,
    `過失相殺：${v.input.negligence ? 'あり' : 'なし'}／素因減額：${v.input.predisposition ? 'あり' : 'なし'}`,
    `選んだ案：${COMPARABLE.map((id) => `${id}=${o[id]}`).join(' ')} U11=${o.U11}`,
    `充当：自賠責 ${o.application}・任意保険 ${o.applicationNini}／日数：${o.dayCount}／端数：${o.rounding}`,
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
  if (el.dataset.date || el.dataset.month) {
    const r = (el.dataset.date ? parseJpDate : parseJpMonth)(el.value);
    el.classList.toggle('bad', !!r.error);
    el.title = r.error || r.note || '';
    if (r.error) return;                                    // 読めない間は、前の値のまま
    setPath(path, r.iso);
    if (e.type === 'change') el.value = (el.dataset.date ? jpDate : jpMonth)(r.iso);   // 元号の書き方にそろえて見せる
    if (path === 'basic.accidentDate') {
      const auto = legalRate(r.iso);
      const ri = $('#rate-input');
      if (ri) ri.placeholder = auto === null ? '入れてください' : `空欄なら事故日の法定利率 ${pct(auto)}`;
    }
    if (e.type === 'change' && el.dataset.rerender) renderForm();
    recompute();
    return;
  }
  if (HOSP_PATH.test(path) && e.type === 'change') { setPath(path, el.value); refreshHosp(); recompute(); return; }
  setPath(path, el.dataset.cover ? (el.checked ? 'yes' : 'no') : el.type === 'checkbox' ? el.checked : el.dataset.bool ? el.value === 'true' : el.value);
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
  downloadBlob(name, new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
}
function downloadBlob(name, blob) {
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
  if (act === 'screen') { screen = btn.dataset.screen; renderForm(); renderResult(); window.scrollTo(0, 0); return; }
  if (act === 'coverReset') {
    const pr = state.property;
    for (const k of ['repair', 'totalLoss', 'tow', 'rental', 'hyoka', 'kyusha']) pr[k].cover = '';
    pr.totalLoss.buyCover = '';
    pr.extra.forEach((x) => { x.cover = ''; });
    renderForm(); renderResult(); return;
  }
  if (act === 'usePropDetail') { state.property.enabled = true; renderForm(); renderResult(); return; }
  if (act === 'useDetail') { state.detail.enabled = true; renderForm(); renderResult(); return; }
  if (act === 'kyotsuExport') { exportKyotsu(); return; }
  if (act === 'listExport') { exportList(); return; }
  if (act === 'listView') { showList(btn.dataset.mode); return; }
  if (act === 'closeListDialog') { $('#list-dialog')?.close(); return; }
  if (act === 'closeFilled') { filled = null; opp = null; exportTarget = 'new'; templateMsg = ''; renderForm(); renderResult(); return; }
  if (act === 'oppImport') { importFromOpp(btn.dataset.what, btn.dataset.side); return; }
  if (act === 'forgetTemplate') { forgetTemplate().catch(() => {}); storedTemplate = null; if (template?.stored) template = null; templateMsg = ''; renderForm(); return; }
  if (act === 'akaiDaily') {
    const key = btn.dataset.key, s = AKAI.standards[key], part = state.detail[key];
    part.daily = String(s.daily);
    const note = `日額${s.daily.toLocaleString('ja-JP')}円（${akaiSrc(s.page)}の${key === 'hospCare' ? '近親者付添人の' : ''}基準）`;
    if (!part.reason) part.reason = note;
    renderForm(); renderResult(); return;
  }
  if (act === 'lossRateFill') {
    const g = btn.dataset.grade, rate = lossRateOf(g);
    if (rate === null) return;
    const ip = state.detail.ippitsu;
    ip.periods[i].lossRate = String(rate);
    const note = `期間${i + 1}：${g}級の労働能力喪失率${rate}%（${LOSS_RATES.source}）`;
    if (!ip.reason.includes(note)) ip.reason = [ip.reason, note].filter(Boolean).join('。');
    renderForm(); renderResult(); return;
  }
  if (act === 'akaiLossEnd') {
    const d = state.detail;
    const r = akaiLossEnd(d.life, state.case, { accidentDate: state.basic.accidentDate });
    if (!r.ok) return;
    const ps = d.ippitsu.periods;
    let k = ps.map((p, j) => (p.income !== '' ? j : -1)).filter((j) => j >= 0).pop();
    if (k === undefined) k = 0;
    ps[k].endAge = String(r.endAge);
    if (!d.ippitsu.reason.includes(r.text)) d.ippitsu.reason = [d.ippitsu.reason, r.text].filter(Boolean).join('。');
    renderForm(); renderResult(); return;
  }
  if (act === 'akaiPeriods') {
    const d = state.detail, c = computeDetail(d, state.case, { accidentDate: state.basic.accidentDate, rate: rateOf(state) ?? 0 });
    const out = state.case.treatments.filter((t) => t.kind === '通院' && t.start && t.end);
    const ins = state.case.treatments.filter((t) => t.kind === '入院' && t.start && t.end);
    const span = (list) => (list.length ? (Date.parse(list.map((t) => t.end).sort().pop()) - Date.parse(list.map((t) => t.start).sort()[0])) / 86400000 + 1 : 0);
    const inDays = c.inDaysTotal || ins.reduce((s, t) => s + (Date.parse(t.end) - Date.parse(t.start)) / 86400000 + 1, 0);
    d.akai.inDays = inDays ? String(inDays) : '';
    const outSpan = Math.max(0, span(out) - (ins.length && out.length ? ins.filter((t) => t.start >= out.map((x) => x.start).sort()[0]).reduce((s, t) => s + (Date.parse(t.end) - Date.parse(t.start)) / 86400000 + 1, 0) : 0));
    d.akai.outDays = outSpan ? String(outSpan) : '';
    d.akai.visits = c.outDaysTotal ? String(c.outDaysTotal) : '';
    akaiOpen.add('solatium');
    renderForm(); return;
  }
  if (act === 'akaiSolatium') {
    const d = state.detail, kind = btn.dataset.kind, a = d.akai;
    let amount = 0, text = '';
    if (kind === '入通院慰謝料') { const r = akaiInjury(a); if (!r.ok) return; amount = r.amount; text = r.text; }
    if (kind === '後遺障害慰謝料') { const r = akaiSequela(a.grade); if (!r) return; amount = r.amount; text = r.text; }
    if (kind === '死亡慰謝料') {
      const it = AKAI.standards.death.items.find((x) => x[0] === a.death); if (!it) return;
      amount = it[1] === it[2] ? it[1] : Number(a.deathAmount); if (!amount) return;
      text = `${it[0]}。${akaiSrc(AKAI.standards.death.page)}の基準（${it[1] === it[2] ? `${it[1].toLocaleString('ja-JP')}円` : `${it[1].toLocaleString('ja-JP')}円〜${it[2].toLocaleString('ja-JP')}円`}）`;
    }
    const same = (r) => (kind === '入通院慰謝料' ? ['入通院慰謝料', '傷害慰謝料', '通院慰謝料', '入院慰謝料'].includes(r.kind) : r.kind === kind);
    let row = d.solatium.find((r) => same(r) && !r.amount) || d.solatium.find(same);
    if (!row) { if (d.solatium.length >= MAX.solatium) return; row = { ...ROW_SHAPES.solatium, kind }; d.solatium.push(row); }
    row.amount = String(amount);
    row.reason = text;
    akaiOpen.add('solatium');
    renderForm(); renderResult(); return;
  }
  if (act === 'wageFill') {
    const d = state.detail;
    const r = wageCensus(d.wage, state.case, { accidentDate: state.basic.accidentDate });
    if (!r.ok) return;
    const target = btn.dataset.target;
    const part = target === 'kyugyo' ? d.kyugyo : d.ippitsu;
    const p = part.periods[i];
    if (target === 'kyugyo') p.daily = String(r.daily); else p.income = String(r.rated);
    const note = `期間${i + 1}：${r.text}${target === 'kyugyo' ? `÷365＝日額${r.daily.toLocaleString('ja-JP')}円` : ''}`;
    if (!part.reason.includes(note)) part.reason = [part.reason, note].filter(Boolean).join('。');
    wageOpen.add(target);
    renderForm(); renderResult(); return;
  }
  if (act === 'addRow' || act === 'delRow') {
    const list = getPath(btn.dataset.list);
    if (act === 'addRow') {
      const key = btn.dataset.list.split('.').pop();
      const row = { ...ROW_SHAPES[key] };
      if (key === 'treatments') row.kind = '通院';
      if (key === 'solatium') row.kind = '通院慰謝料';
      if (key === 'liability') row.basis = '民法７０９条';
      if (key === 'heirs') { let n = 1; while (list.some((h) => h.key === `h${n}`)) n++; row.key = `h${n}`; }
      if (btn.dataset.label) row.label = btn.dataset.label;
      // よく使う費目は、赤い本の基準の単価を下書きとして入れる
      if (key === 'tsukisoi') row.price = String(AKAI.standards.tsukisoi.daily);
      if (key === 'careFuture' && !list.length) row.price = String(AKAI.standards.careFuture.daily);
      if (key === 'bills' || key === 'transport') { const prev = list[list.length - 1]; if (prev) row.hospital = prev.hospital; }
      list.push(row);
    } else {
      const gone = list.splice(i, 1)[0];
      // 相続人を消したときは、その人を受取人にしていた既払金を被相続人の分に戻す
      if (btn.dataset.list === 'death.heirs' && gone) for (const p of state.payments) if (p.heir === gone.key) p.heir = '';
    }
    renderForm(); renderResult(); return;
  }
  if (act === 'addDamage') state.damages.push({ group: 'other', label: '', amount: '' });
  else if (act === 'delDamage') state.damages.splice(i, 1);
  else if (act === 'addPayment') state.payments.push({ date: '', type: 'jibai', amount: '', application: '', note: '', niniKind: 'other', heir: '' });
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
  if (el.dataset.act === 'szPick') { if (el.value && sz) { try { applySouzoku(el.value); } catch (err) { szInfo = { title: `計算できません：${err.message}`, warnings: [], used: [] }; renderForm(); } } return; }
  if (el.dataset.act === 'example' && el.value) {
    const ex = EXAMPLES.find((x) => x.id === el.value);
    state = stateFromExample(ex);
    if (ex.note) state.meta.memo = ex.note;
    renderForm(); renderResult();
  }
  if (el.dataset.act === 'lossGrade') { lossGrade = el.value; renderForm(); }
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
  // 医療機関の欄は、空のままクリックすると、入れたことのある医療機関の一覧を開く（対応しないブラウザでは、文字を入れると候補が出る）
  form.addEventListener('click', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || el.getAttribute('list') !== 'hosp-list' || el.value || !hospNames().length) return;
    try { el.showPicker?.(); } catch { /* 開けないときは、文字を入れると候補が出る */ }
  });
  $('#result').addEventListener('change', (e) => { if (e.target.dataset.path) onInput(e); });   // 結果の欄の中の選択（人傷会社の請求額の U8 など）
  form.addEventListener('toggle', (e) => {
    const w = e.target.dataset?.wage; if (w) { if (e.target.open) wageOpen.add(w); else wageOpen.delete(w); }
    const k = e.target.dataset?.akai; if (k) { if (e.target.open) akaiOpen.add(k); else akaiOpen.delete(k); }
  }, true);
  form.addEventListener('change', (e) => { if (e.target.dataset.act) onChangeSelectAct(e); else onInput(e); });
  document.addEventListener('click', onClick);
  $('#loadfile').addEventListener('change', onLoadFile);
  form.addEventListener('change', (e) => {
    if (e.target.id === 'kyotsu-remember') rememberTemplate = e.target.checked;
    if (e.target.name === 'kyotsu-target') { exportTarget = e.target.value; renderForm(); renderResult(); }
  });
  // 前に覚えさせた共通書式があれば使う
  loadTemplate().then((t) => { if (!t) return; storedTemplate = { name: t.name, savedAt: t.savedAt }; if (!template) template = { ...t, stored: true }; if (screen === 'kyotsu') renderForm(); }).catch(() => {});
  form.addEventListener('change', (e) => {
    if (e.target.id === 'sz-file' && e.target.files[0]) onSouzokuFile(e.target.files[0]);
  });
  form.addEventListener('change', (e) => {
    if (e.target.id !== 'kyotsu-file' && e.target.id !== 'kyotsu-filled') return;
    const f = e.target.files[0];
    if (!f) return;
    onTemplateFile(f, e.target.id === 'kyotsu-filled' ? 'filled' : 'blank');
  });
  renderForm(); renderResult();
});
