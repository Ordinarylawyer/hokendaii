// 表示の小道具（DOM を使わないのでテストからも読める）
export const pct = (r) => `${+(r * 100).toFixed(4)}%`;
export function wareki(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return iso || '';
  const [y, m, d] = iso.split('-').map(Number);
  const eras = [['令和', '2019-05-01', 2018], ['平成', '1989-01-08', 1988], ['昭和', '1926-12-25', 1925]];
  for (const [name, start, base] of eras) {
    if (iso >= start) { const n = y - base; return `${name}${n === 1 ? '元' : n}年${m}月${d}日`; }
  }
  return iso;
}
export const nextDay = (iso) => { const t = new Date(`${iso}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
