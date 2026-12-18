// 死亡事案：相続人ごとの計算
//   被相続人（被害者）の損害と既払金を相続分で費目ごとに分け、相続人の固有の損害（遺族固有の慰謝料など）と、
//   その相続人だけが受けた給付（遺族年金など）を加えて、相続人ごとに計算し直す（遅延損害金・充当・主文も相続人ごと）。
//   相続人と相続分は手で入れるか、相続関係説明図等メーカー（souzokufig）で保存した JSON から、具体的事情を考慮した割合で取り込む。
import '../../vendor/souzoku-engine.js';

const SE = () => globalThis.SouzokuEngine;
export const HEIR_MAX = 40;        // 相続人の上限（共通書式の相続等一覧表は8人ずつシートを複製して書く）
export const HEIR_PER_SHEET = 8;   // 共通書式の相続等一覧表の列（F〜M）
export const RELATIONS = ['配偶者', '子', '父母', '兄弟姉妹'];   // 共通書式の続柄の選択肢

export function emptyDeath() {
  return { enabled: false, decedent: '', deathDate: '', source: '', heirs: [] };
}
// 相続人の行。key は既払金の受取人（payments[].heir）と結び付ける識別子。
//   own：固有の慰謝料（民法711条）、ownOther/ownOtherLabel：その他の固有の損害
export const HEIR_SHAPE = { key: '', name: '', relation: '', share: '', own: '', ownOther: '', ownOtherLabel: '' };

const z2h = (s) => String(s ?? '').replace(/[０-９／．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim();
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
// 相続分の文字（「1/2」「２分の１」「1」「0.5」）を分数にする。読めなければ null
export function parseShare(text) {
  const s = z2h(text).replace(/\s/g, '');
  if (!s) return null;
  let m = /^(\d+)\/(\d+)$/.exec(s) || /^(\d+)分の(\d+)$/.exec(s);
  if (m) {
    const [n, d] = s.includes('分の') ? [Number(m[2]), Number(m[1])] : [Number(m[1]), Number(m[2])];
    if (!d) return null;
    const g = gcd(n, d);
    return { n: n / g, d: d / g };
  }
  m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (m) {
    const d = 10 ** (m[2] ? m[2].length : 0);
    const n = Number(m[1]) * d + Number(m[2] || 0);
    const g = gcd(n, d);
    return { n: n / g, d: d / g };
  }
  return null;
}
export const shareText = (f) => (!f ? '' : f.d === 1 ? String(f.n) : `${f.d}分の${f.n}`);
// 額 × 相続分（円未満切り捨て。整数で計算する）
export const byShare = (amount, f) => (f ? Math.floor((amount * f.n) / f.d) : 0);

// 相続分の合計の点検
export function shareCheck(heirs) {
  const fs = heirs.map((h) => parseShare(h.share));
  if (fs.some((f) => !f)) return { ok: false, message: '相続分を「1/2」のような分数で入れてください。' };
  let n = 0, d = 1;
  for (const f of fs) { n = n * f.d + f.n * d; d *= f.d; const g = gcd(n, d); n /= g; d /= g; }
  return n === d ? { ok: true } : { ok: false, message: `相続分の合計が ${d === 1 ? n : `${d}分の${n}`} で、1 になりません。` };
}

// ---------- souzokufig の JSON ----------
// 読み込んだ JSON は信頼しない：形を確かめ、人の数を限り、文字は表示のときに必ずエスケープする
export function readSouzokufig(text) {
  let s;
  try { s = JSON.parse(text); } catch { throw new Error('JSON として読めません。'); }
  if (!s || typeof s !== 'object' || !Array.isArray(s.persons) || !Array.isArray(s.events)) throw new Error('相続関係説明図等メーカーで保存した JSON ではないようです。');
  if (s.persons.length > 500 || s.events.length > 3000) throw new Error('人数・出来事が多すぎます。');
  return s;
}
// 死亡の記録がある人（被相続人の候補）。root（説明図の被相続人）を先に
export function decedentCandidates(sz) {
  const dead = new Set(sz.events.filter((e) => e && e.type === 'death' && e.date).map((e) => String(e.person)));
  const name = (id) => String(sz.persons.find((p) => String(p.id) === id)?.name || '（名前なし）').slice(0, 60);
  const ids = [...dead].filter((id) => sz.persons.some((p) => String(p.id) === id));
  ids.sort((a, b) => (a === String(sz.rootId) ? -1 : b === String(sz.rootId) ? 1 : 0));
  return ids.map((id) => ({ id, name: name(id), date: String(sz.events.find((e) => e.type === 'death' && String(e.person) === id)?.date || '').slice(0, 10) }));
}
const relationOf = (role) => {
  const r = String(role || '');
  for (const x of RELATIONS) if (r.startsWith(x)) return x;
  if (/^(父|母|養父|養母)/.test(r)) return '父母';
  return r.slice(0, 30);
};
// 被相続人 decId の相続（数次相続を含む）で、最後に取得する人と、第1次の遺産に対する割合を求める。
//   具体的事情（相続放棄・遺産分割・遺言など）の入力があればそれを考慮する（souzokufig の「具体的事情を考慮して計算」）
export function heirsFromSouzokufig(sz, decId, today) {
  const E = SE();
  if (!E) throw new Error('相続の計算の部品を読み込めませんでした。');
  const res = E.computeAll(sz, decId, { baseDate: (sz.opts && sz.opts.baseDate) || today, illegit2001: sz.opts && sz.opts.illegit2001, illegit2001ByDec: (sz.opts && sz.opts.illegitByDec) || {}, concrete: true, today });
  const first = res.estates.find((e) => e.key === decId) || res.estates[0];
  const name = (id) => String(sz.persons.find((p) => String(p.id) === String(E.baseId(id)))?.name || '（名前なし）').slice(0, 60);
  const warnings = [];
  for (const e of res.estates) for (const w of e.warnings || []) warnings.push(String(w).slice(0, 300));
  const heirs = res.final.filter((f) => !f.share.isZero()).map((f, i) => {
    const direct = (first?.heirs || []).find((h) => String(h.id) === String(f.id));
    const via = f.routes.some((r) => r.route.length > 1);
    return {
      ...HEIR_SHAPE, key: `h${i + 1}`, name: name(f.id),
      relation: direct && !via ? relationOf(direct.role) : `${via ? '相続人の相続人' : ''}`,
      share: f.share.toString(),
      noHeir: !!f.noHeir,
    };
  });
  if (res.final.some((f) => f.noHeir)) warnings.push('相続人のいない人がいます（その人の分は、その人の相続財産として扱われます）。');
  if (!res.total.eq(E.Fr.of(1))) warnings.push(`取得する割合の合計が ${res.total.toJa()} で、1 になりません。`);
  const used = res.estates.filter((e) => !e.presumptive).map((e) => `亡${name(e.key)}の相続：${e.concrete ? '具体的事情を考慮' : '法定相続分'}`);
  return { heirs: heirs.map(({ noHeir, ...h }) => h), warnings, used, decedentName: name(decId) };
}

// ---------- 相続人ごとの計算 ----------
// 相続人 h の計算に使う状態：被相続人の損害（費目ごと）と、受取人を決めていない既払金を相続分で分け、
// その相続人の固有の損害と、その相続人が受けた給付を加える
export function heirState(state, h, damagesOf) {
  const f = parseShare(h.share);
  const s = JSON.parse(JSON.stringify(state));
  const amt = (v) => { const n = Number(z2h(v).replace(/[,，円]/g, '')); return Number.isFinite(n) ? Math.round(n) : 0; };
  const estate = damagesOf(state).filter((d) => amt(d.amount) > 0);
  s.damages = estate.map((d) => ({ group: d.group, label: `${d.label || ''}（相続分）`, amount: String(byShare(amt(d.amount), f)) }));
  if (amt(h.own) > 0) s.damages.push({ group: 'solatium', label: '固有の慰謝料（民法711条）', amount: String(amt(h.own)) });
  if (amt(h.ownOther) > 0) s.damages.push({ group: 'other', label: h.ownOtherLabel || '固有の損害', amount: String(amt(h.ownOther)) });
  s.detail = { ...s.detail, enabled: false };
  s.payments = state.payments.flatMap((p) => {
    if (!p.heir) return [{ ...p, amount: String(byShare(amt(p.amount), f)), _share: true }];
    // 受給権者の遺族年金・労災の遺族補償給付は、その相続人が相続した逸失利益からだけ控除する（最大判平成5年3月24日）
    if (p.heir !== h.key) return [];
    return [['pension', 'pension_izoku', 'rosai_izoku'].includes(p.type) ? { ...p, groups: ['ippitsu', 'negative'] } : { ...p }];
  });
  for (const k of ['jinshoLimit', 'jinshoCourtStandard']) if (amt(state.basic[k]) > 0) s.basic[k] = String(byShare(amt(state.basic[k]), f));
  if (String(state.basic.jinshoJibaiStandard ?? '') !== '') s.basic.jinshoJibaiStandard = String(byShare(amt(state.basic.jinshoJibaiStandard), f));
  if (amt(state.recovery.jibaiLimit) > 0) s.recovery.jibaiLimit = String(byShare(amt(state.recovery.jibaiLimit), f));
  if (state.options.attorneyMode === 'amount') s.options.attorneyAmount = String(byShare(amt(state.options.attorneyAmount), f));
  s.case = { ...s.case, plaintiff: h.name || s.case.plaintiff };
  s.death = { ...s.death, enabled: false };
  // 物損は相続人ごとには分けない（被相続人の欄で計算する）
  s.propertyDamages = []; s.property = { ...s.property, enabled: false, insurance: { ...s.property.insurance, paid: '' }, paid: [], attorney: '' };
  return s;
}

// 被相続人の欄の計算に使う状態：受取人を決めた既払金（遺族年金など）と固有の損害を除いた、相続前の損害
export function estateState(state) {
  const s = JSON.parse(JSON.stringify(state));
  s.payments = state.payments.filter((p) => !p.heir);
  // 弁護士費用は相続人ごとに計上する（被相続人の欄には計上しない）
  s.options.attorneyMode = 'none';
  return s;
}

export const deathActive = (state) => !!state.death?.enabled && state.death.heirs.length > 0;
export const hasOwnSolatium = (state) => deathActive(state) && state.death.heirs.some((h) => Number(z2h(h.own).replace(/[,，円]/g, '')) > 0);
