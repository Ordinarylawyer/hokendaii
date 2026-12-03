// アプリ独自の損害額一覧表（sheet.mjs の buildListSheets）を、画面で見る HTML にする。DOM を使わない
import { esc } from './charts.mjs';
import { serialDate } from './xlsx.mjs';
import { wareki } from './format.mjs';

const fmtCell = (c) => {
  if (c === null || c === undefined) return '';
  const cell = typeof c === 'object' ? c : { v: c };
  const v = cell.v;
  if (v === null || v === undefined || v === '') return '';
  if (cell.s === 'date' && typeof v === 'number') return esc(wareki(serialDate(v)));
  if (cell.s === 'pct' && typeof v === 'number') return `${Math.round(v * 10000) / 100}%`;
  if (cell.s === 'coef' && typeof v === 'number') return v.toFixed(4);
  if (typeof v === 'number') return Math.round(v).toLocaleString('ja-JP');
  return esc(v).replace(/\n/g, '<br>');
};
const CLS = { title: 'lv-title', head: 'lv-head', sec: 'lv-sec', num: 'lv-num', numb: 'lv-num lv-b', note: 'lv-note', pct: 'lv-num', coef: 'lv-num', date: 'lv-date', text: '' };

export function listHtml(sheets) {
  return sheets.map((sh) => {
    // 行の幅（結合の中に置かれた null は数えない）
    const rowWidth = (row) => { let n = 0, cover = 0; for (const c of row || []) { if (cover > 0) { cover--; if (c === null) continue; } const sp = c && typeof c === 'object' && c.span ? c.span : 1; n += sp; cover = sp - 1; } return n; };
    const width = Math.max(...sh.rows.filter((r) => r && r.length && !(r[0] && r[0].s === 'title')).map(rowWidth), 1);
    const rows = sh.rows.map((row) => {
      if (!row || !row.length) return '<tr class="lv-gap"><td colspan="' + width + '"></td></tr>';
      const first = row[0];
      if (first && typeof first === 'object' && first.s === 'title') return '';
      const tds = [];
      let used = 0;
      let cover = 0;
      for (let i = 0; i < row.length; i++) {
        const c = row[i];
        if (cover > 0) { cover--; if (c === null) continue; }   // 結合の中
        const span = c && typeof c === 'object' && c.span ? c.span : 1;
        cover = span - 1;
        const s = c && typeof c === 'object' ? c.s : (typeof c === 'number' ? 'num' : 'text');
        const tag = s === 'head' ? 'th' : 'td';
        tds.push(`<${tag}${CLS[s] ? ` class="${CLS[s]}"` : ''}${span > 1 ? ` colspan="${span}"` : ''}>${fmtCell(c)}</${tag}>`);
        used += span;
      }
      if (used < width) tds.push(`<td colspan="${width - used}"></td>`);
      return `<tr>${tds.join('')}</tr>`;
    }).join('');
    const title = sh.rows[0]?.[0]?.v || sh.name;
    return `<section class="lv-sheet"><h2>${esc(title)}</h2><div class="scroll"><table class="lv">${rows}</table></div></section>`;
  }).join('');
}
