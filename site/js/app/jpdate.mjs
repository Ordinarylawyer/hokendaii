// 日付の入力：元号（令和7年4月1日、R7.4.1、令7.4.1 など）と西暦（2025-04-01、2025/4/1 など）を読む
//   交通事故証明書などの元号の日付を、そのまま入れられるようにする。読めた日付は 'YYYY-MM-DD' で持つ。
const ERAS = [
  // [正式名, 略記（ローマ字・漢字1字）, 元年の西暦, 始まりの日, 終わりの日（次の元号の始まりの日。その日も旧元号で書かれることがある）]
  ['令和', ['R', '令'], 2019, '2019-05-01', '9999-12-31'],
  ['平成', ['H', '平'], 1989, '1989-01-08', '2019-04-30'],
  ['昭和', ['S', '昭'], 1926, '1926-12-25', '1989-01-07'],
  ['大正', ['T', '大'], 1912, '1912-07-30', '1926-12-25'],
  ['明治', ['M', '明'], 1868, '1868-01-25', '1912-07-30'],
];
const half = (s) => String(s ?? '').replace(/[０-９Ａ-Ｚａ-ｚ．／－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[‐－―ー]/g, '-').replace(/\s+/g, '');
const pad = (n) => String(n).padStart(2, '0');
const valid = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };

// 文字 → { iso }（元号を直したときは note も）か { error }。空なら { iso: '' }
export function parseJpDate(text) {
  const s = half(text);
  if (!s) return { iso: '' };
  let m = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(s) || /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return valid(y, mo, d) ? { iso: `${y}-${pad(mo)}-${pad(d)}` } : { error: 'ない日付です。' };
  }
  m = /^(令和|平成|昭和|大正|明治|[RHSTMrhstm]|令|平|昭|大|明)\.?(元|\d{1,2})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(s);
  if (!m) return { error: '日付として読めません（例：令和7年4月1日、R7.4.1、2025-04-01）。' };
  const key = m[1].toUpperCase();
  const era = ERAS.find(([name, abbr]) => name === m[1] || abbr.includes(key) || abbr.includes(m[1]));
  const n = m[2] === '元' ? 1 : Number(m[2]);
  const [y, mo, d] = [era[2] + n - 1, Number(m[3]), Number(m[4])];
  if (!n || !valid(y, mo, d)) return { error: 'ない日付です。' };
  const iso = `${y}-${pad(mo)}-${pad(d)}`;
  // 改元をまたいだ書き方（平成31年5月1日・令和元年4月30日など）は、同じ日を正しい元号に直して読む
  if (iso < era[3] || iso > era[4]) {
    if (iso < ERAS[ERAS.length - 1][3]) return { error: '明治改元より前の日付は入れられません。' };
    return { iso, note: `${era[0]}${m[2]}年${mo}月${d}日は${jpDate(iso)}として読みました。` };
  }
  return { iso };
}

// 'YYYY-MM-DD' → 元号の表示（令和7年4月1日）。読めなければそのまま
export function jpDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return iso || '';
  const [y, mo, d] = iso.split('-').map(Number);
  const era = ERAS.find((e) => iso >= e[3]);
  if (!era) return iso;
  const n = y - era[2] + 1;
  return `${era[0]}${n === 1 ? '元' : n}年${mo}月${d}日`;
}

// 年月（診療月など）：令和7年4月、R7.4、2025-04 → 'YYYY-MM'
export function parseJpMonth(text) {
  const s = half(text);
  if (!s) return { iso: '' };
  const r = parseJpDate(/[日]$/.test(s) ? s : `${s.replace(/月$/, '')}${/年/.test(s) ? '月' : '.'}1`);
  if (r.error) return { error: '年月として読めません（例：令和7年4月、R7.4、2025-04）。' };
  return { iso: r.iso.slice(0, 7) };
}

// 'YYYY-MM' → 令和7年4月
export function jpMonth(ym) {
  if (!/^\d{4}-\d{2}$/.test(ym || '')) return ym || '';
  return jpDate(`${ym}-01`).replace(/1日$/, '');
}
