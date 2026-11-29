// 図（SVG の文字列を作る）。外部のライブラリは使わない。DOM を使わないのでテストからも読める。
import { BENEFITS, GROUPS } from '../engine/engine.mjs';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const yen = (n) => (Number.isFinite(n) ? `${Math.round(n).toLocaleString('ja-JP')}円` : '—');
const man = (n) => {
  if (!Number.isFinite(n)) return '';
  const a = Math.abs(n);
  if (a >= 1e8) return `${(n / 1e8).toFixed(2).replace(/\.?0+$/, '')}億`;
  if (a >= 1e4) return `${(n / 1e4).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '')}万`;
  return `${Math.round(n)}`;
};

// 支払の種類ごとの色（凡例と表で共通）
export const COLOR = {
  remain: '#004878', predisposition: '#8d99a6', negligence: '#c3ccd5', interest: '#b0413e', discarded: '#e5e8ec',
  jibai: '#e07b39', nini: '#f0b93a', rosai: '#2f8f5b', pension: '#7bbf93', kenpo: '#3d7cc9', kaigo: '#8a6fd1',
  jinsho: '#c2417a', social: '#5c8f6f', recovery: '#d98bb0', victim: '#004878', unused: '#e5e8ec',
};
export function colorOf(type) {
  if (type === 'jibai') return COLOR.jibai;
  if (type === 'nini') return COLOR.nini;
  if (type?.startsWith('rosai')) return COLOR.rosai;
  if (type === 'pension') return COLOR.pension;
  if (type?.startsWith('kenpo')) return COLOR.kenpo;
  if (type === 'kaigo_hoken') return COLOR.kaigo;
  if (type === 'jinsho') return COLOR.jinsho;
  if (type === 'jinsho_jibai_recovery') return COLOR.recovery;
  return COLOR.social;
}
export const shortLabel = (type) => ({
  jibai: '自賠責', nini: '任意保険', rosai_ryoyo: '労災 療養', rosai_kyugyo: '労災 休業', rosai_shogai: '労災 障害',
  rosai_izoku: '労災 遺族', rosai_sosai: '労災 葬祭', rosai_kaigo: '労災 介護', pension: '年金', kenpo_ryoyo: '健保 療養',
  kenpo_shobyo: '健保 傷病手当金', kenpo_maiso: '健保 埋葬料', kaigo_hoken: '介護保険', social_unspecified: '社会保険',
  jinsho: '人傷', jinsho_jibai_recovery: '人傷の自賠責回収', non_deductible: '控除しない',
}[type] || BENEFITS[type]?.label || type);

const W = 640;          // viewBox の幅（表示は CSS で 100%）
const LABEL = 150;      // 左の見出しの幅
const RIGHT = 90;       // 右の数字の幅
const ROW = 26;

function frame(h, body, title) {
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(title)}" xmlns="http://www.w3.org/2000/svg"><title>${esc(title)}</title>${body}</svg>`;
}
const text = (x, y, s, cls = '', anchor = 'start') => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${esc(s)}</text>`;
const rect = (x, y, w, h, fill, tip) => (w > 0.2 ? `<rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${h}" fill="${fill}"><title>${esc(tip)}</title></rect>` : '');

// 色見本（CSP で style 属性を使えないため、小さな SVG で描く）
export const swatch = (c) => `<svg class="sw" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="${esc(c)}"/></svg>`;
export function legend(items) {
  // 同じ色の項目は 1 つにまとめる（労災の各給付など）
  const merged = [];
  for (const [c, l] of items) {
    const e = merged.find((m) => m[0] === c);
    if (!e) merged.push([c, l]); else if (!e[1].split('・').includes(l)) e[1] += `・${l}`;
  }
  return `<ul class="legend">${merged.map(([c, l]) => `<li>${swatch(c)}${esc(l)}</li>`).join('')}</ul>`;
}
// 凡例用の大まかな種類名
export const categoryLabel = (type) => (type?.startsWith('rosai') ? '労災' : type?.startsWith('kenpo') ? '健保' : shortLabel(type));

// 1 ウォーターフォール：損害額から残元本まで
export function waterfall(view) {
  const r = view.r;
  const rows = [];
  rows.push({ label: '損害額', from: 0, to: r.damageTotal, color: COLOR.remain, kind: 'total' });
  let cur = r.damageTotal;
  if (r.afterPredisposition !== r.damageTotal) { rows.push({ label: '素因減額', from: r.afterPredisposition, to: cur, color: COLOR.predisposition }); cur = r.afterPredisposition; }
  if (r.afterNegligence !== cur) { rows.push({ label: '過失相殺', from: r.afterNegligence, to: cur, color: COLOR.negligence }); cur = r.afterNegligence; }
  rows.push({ label: '過失相殺後', from: 0, to: cur, color: COLOR.remain, kind: 'total' });
  const byIndex = new Map();
  for (const a of r.allocations) {
    const k = a.index ?? -1;
    const e = byIndex.get(k) || { type: a.type, date: a.date, amount: 0 };
    e.amount += a.amount; byIndex.set(k, e);
  }
  const list = [...byIndex.entries()].sort((x, y) => (x[1].date < y[1].date ? -1 : x[1].date > y[1].date ? 1 : x[0] - y[0]));
  for (const [, e] of list) {
    if (!e.amount) continue;
    rows.push({ label: `${shortLabel(e.type)} ${e.date.slice(2).replace(/-/g, '.')}`, from: cur - e.amount, to: cur, color: colorOf(e.type) });
    cur -= e.amount;
  }
  rows.push({ label: '残元本', from: 0, to: cur, color: COLOR.remain, kind: 'total' });
  const max = r.damageTotal || 1;
  const sx = (v) => LABEL + (v / max) * (W - LABEL - RIGHT);
  const h = rows.length * ROW + 10;
  let body = '';
  rows.forEach((row, i) => {
    const y = 5 + i * ROW;
    body += text(LABEL - 6, y + 17, row.label, row.kind ? 'lb strong' : 'lb', 'end');
    body += rect(sx(row.from), y + 4, sx(row.to) - sx(row.from), ROW - 8, row.color, `${row.label}：${yen(row.to - row.from)}`);
    body += text(W - 4, y + 17, (row.kind ? '' : '−') + man(row.to - row.from), 'num', 'end');
    if (i < rows.length - 1 && !row.kind) body += `<line x1="${sx(row.from).toFixed(1)}" x2="${sx(row.from).toFixed(1)}" y1="${y + ROW - 4}" y2="${y + ROW + 4}" class="guide"/>`;
  });
  const types = [...new Set(list.map(([, e]) => e.type))];
  return frame(h, body, '損害額から残元本までの流れ') + legend([[COLOR.remain, '損害額・残元本'], ...(r.afterPredisposition !== r.damageTotal ? [[COLOR.predisposition, '素因減額']] : []), [COLOR.negligence, '過失相殺'], ...types.map((t) => [colorOf(t), categoryLabel(t)])]);
}

// 2 費目別の積み上げ：費目ごとに、何で埋まり、いくら残るか
export function byGroup(view) {
  const r = view.r;
  const keys = Object.keys(r.groups);
  const max = Math.max(1, ...keys.map((k) => r.groups[k].court));
  const sx = (v) => (v / max) * (W - LABEL - RIGHT);
  const h = keys.length * (ROW + 6) + 10;
  const types = new Set();
  let body = '';
  keys.forEach((k, i) => {
    const g = r.groups[k];
    const y = 5 + i * (ROW + 6);
    let x = LABEL;
    body += text(LABEL - 6, y + 17, GROUPS[k] ? short(GROUPS[k]) : k, 'lb', 'end');
    const parts = [];
    const al = {};
    for (const a of r.allocations.filter((a) => a.group === k)) al[a.type] = (al[a.type] || 0) + a.amount;
    for (const [t, v] of Object.entries(al)) { parts.push([colorOf(t), v, `${shortLabel(t)}：${yen(v)}`]); types.add(t); }
    parts.push([COLOR.remain, g.claim, `残額：${yen(g.claim)}`]);
    const neg = g.afterPre - (g.claim + Object.values(al).reduce((s, v) => s + v, 0));
    parts.push([COLOR.negligence, neg, `過失相殺：${yen(neg)}`]);
    if (g.court !== g.afterPre) parts.push([COLOR.predisposition, g.court - g.afterPre, `素因減額：${yen(g.court - g.afterPre)}`]);
    for (const [c, v, tip] of parts) { body += rect(x, y + 4, sx(v), ROW - 8, c, tip); x += sx(Math.max(0, v)); }
    body += text(W - 4, y + 17, `残 ${man(g.claim)}`, 'num', 'end');
  });
  return frame(h, body, '費目ごとの損害額と、その埋まり方') + legend([[COLOR.remain, '残額'], ...[...types].map((t) => [colorOf(t), categoryLabel(t)]), [COLOR.negligence, '過失相殺'], [COLOR.predisposition, '素因減額']]);
}
const short = (s) => (s.length > 10 ? `${s.slice(0, 10)}…` : s);

// 3 求償（代位）の内訳：給付ごとに、代位で取得した額と取得しなかった額
export function subrogationChart(view) {
  const r = view.r;
  const rows = [];
  for (const s of r.subrogation) {
    if (s.type === 'jinsho') continue;
    rows.push({ label: `${shortLabel(s.type)} ${s.date.slice(2).replace(/-/g, '.')}`, parts: [[colorOf(s.type), s.amount, `代位取得：${yen(s.amount)}`], [COLOR.negligence, s.paid - s.effective, `控除後相殺で被害者の過失分にあたる額：${yen(s.paid - s.effective)}`], [COLOR.discarded, s.discarded, `費目拘束で控除されない額：${yen(s.discarded)}`]], right: man(s.amount) });
  }
  if (r.jinsho) {
    const j = r.jinsho;
    rows.push({ label: '人傷 支払額', parts: [[COLOR.jinsho, j.subrogationRange, `代位の範囲（裁判基準差額説）：${yen(j.subrogationRange)}`], [COLOR.negligence, j.paid - j.subrogationRange, `被害者の過失分などに充てる額：${yen(j.paid - j.subrogationRange)}`]], right: man(j.subrogationRange) });
    if (j.jibaiRecovered) {
      rows.push({ label: '人傷 求償 案A', parts: [[COLOR.jinsho, j.insurerClaim.A, `案A（控除しない・原審）：${yen(j.insurerClaim.A)}`]], right: man(j.insurerClaim.A) });
      rows.push({ label: '人傷 求償 案B', parts: [[COLOR.jinsho, j.insurerClaim.B, `案B（控除する）：${yen(j.insurerClaim.B)}`]], right: man(j.insurerClaim.B) });
      rows.push({ label: '人傷 自賠責回収', parts: [[COLOR.recovery, j.jibaiRecovered, `自賠責からの回収：${yen(j.jibaiRecovered)}`]], right: man(j.jibaiRecovered) });
    }
  }
  if (!rows.length) return '';
  const max = Math.max(1, ...rows.map((row) => row.parts.reduce((s, p) => s + Math.max(0, p[1]), 0)));
  const sx = (v) => (v / max) * (W - LABEL - RIGHT);
  let body = '';
  rows.forEach((row, i) => {
    const y = 5 + i * ROW;
    let x = LABEL;
    body += text(LABEL - 6, y + 17, row.label, 'lb', 'end');
    for (const [c, v, tip] of row.parts) { body += rect(x, y + 4, sx(Math.max(0, v)), ROW - 8, c, tip); x += sx(Math.max(0, v)); }
    body += text(W - 4, y + 17, row.right, 'num', 'end');
  });
  return frame(rows.length * ROW + 10, body, '求償（代位）の内訳') + legend([[COLOR.rosai, '代位取得（色は給付の種類）'], [COLOR.negligence, '被害者の過失分（控除後相殺・人傷）'], [COLOR.discarded, '費目拘束で控除されない額'], ...(r.jinsho?.jibaiRecovered ? [[COLOR.recovery, '人傷会社の自賠責回収']] : [])]);
}

// 4 自賠責の保険金額の配分（被害者優先）と、支払原資が足りないときの配分（U3）
export function capChart(view) {
  const rows = [];
  if (view.jibai) {
    const j = view.jibai;
    rows.push({ label: '自賠責の枠', total: j.limit, parts: [[COLOR.discarded, Math.min(j.alreadyPaid, j.limit), `支払済み：${yen(Math.min(j.alreadyPaid, j.limit))}`], [COLOR.victim, j.victim, `被害者：${yen(j.victim)}`], ...j.insurers.map((x) => [COLOR.rosai, x.paid, `${x.payer}：${yen(x.paid)}`]), [COLOR.unused, j.unused, `残り：${yen(j.unused)}`]] });
  }
  if (view.fund) {
    for (const m of ['A', 'B']) {
      const f = view.fund[m];
      rows.push({ label: m === 'A' ? '原資 案A 按分' : '原資 案B 被害者優先', total: view.fund.fund, parts: [[COLOR.victim, f.victim, `被害者：${yen(f.victim)}`], ...f.insurers.map((x) => [COLOR.rosai, x.paid, `${x.payer}：${yen(x.paid)}`])] });
    }
  }
  if (!rows.length) return '';
  const max = Math.max(1, ...rows.map((r) => r.total));
  const sx = (v) => (v / max) * (W - LABEL - RIGHT);
  let body = '';
  rows.forEach((row, i) => {
    const y = 5 + i * (ROW + 6);
    let x = LABEL;
    body += text(LABEL - 6, y + 17, row.label, 'lb', 'end');
    for (const [c, v, tip] of row.parts) { body += rect(x, y + 4, sx(Math.max(0, v)), ROW - 8, c, tip); x += sx(Math.max(0, v)); }
    body += `<rect x="${LABEL}" y="${y + 4}" width="${sx(row.total).toFixed(1)}" height="${ROW - 8}" class="outline"/>`;
    body += text(W - 4, y + 17, man(row.total), 'num', 'end');
  });
  return frame(rows.length * (ROW + 6) + 10, body, '自賠責の枠と支払原資の配分') + legend([[COLOR.victim, '被害者'], [COLOR.rosai, '社会保険者（代位）'], [COLOR.discarded, '支払済み・残り']]);
}

// 5 時系列：元本の残額の推移と、支払の時点
export function timeline(view) {
  const r = view.r, input = view.input;
  const pts = [{ date: input.accidentDate, principal: r.afterNegligence, label: '事故' }];
  for (const l of r.log) if (l.date && Number.isFinite(l.principal)) pts.push({ date: l.date, principal: l.principal, label: l.step, type: l.type || (l.step === '人傷' ? 'jinsho' : '') });
  const end = input.endDate && input.endDate > pts[pts.length - 1].date ? input.endDate : null;
  const t0 = Date.parse(input.accidentDate), t1 = Date.parse(end || pts[pts.length - 1].date) || t0 + 86400000;
  const span = Math.max(86400000, t1 - t0);
  const L = 60, R = 16, T = 12, B = 34, H = 220;
  const max = Math.max(1, r.afterNegligence);
  const sx = (d) => L + ((Date.parse(d) - t0) / span) * (W - L - R);
  const sy = (v) => T + (1 - v / max) * (H - T - B);
  let d = `M${sx(pts[0].date).toFixed(1)},${sy(pts[0].principal).toFixed(1)}`;
  let prev = pts[0].principal;
  for (const p of pts.slice(1)) { d += ` H${sx(p.date).toFixed(1)} V${sy(p.principal).toFixed(1)}`; prev = p.principal; }
  if (end) d += ` H${sx(end).toFixed(1)}`;
  let body = `<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="axis"/><line x1="${L}" x2="${L}" y1="${T}" y2="${H - B}" class="axis"/>`;
  for (const v of [0, 0.5, 1]) body += text(L - 6, sy(max * v) + 4, man(max * v), 'num', 'end');
  body += `<path d="${d}" class="step"/>`;
  for (const p of pts.slice(1)) body += `<circle cx="${sx(p.date).toFixed(1)}" cy="${sy(p.principal).toFixed(1)}" r="4" fill="${p.type ? colorOf(p.type) : COLOR.remain}"><title>${esc(`${p.date} ${p.label}${p.type ? `（${shortLabel(p.type)}）` : ''}：残元本 ${yen(p.principal)}`)}</title></circle>`;
  body += text(L, H - B + 16, input.accidentDate, 'num');
  body += text(W - R, H - B + 16, end || pts[pts.length - 1].date, 'num', 'end');
  void prev;
  const types = [...new Set(pts.map((p) => p.type).filter(Boolean))];
  return frame(H, body, '元本の残額の推移') + legend([[COLOR.remain, '元本の残額'], ...types.map((t) => [colorOf(t), categoryLabel(t)])]);
}
