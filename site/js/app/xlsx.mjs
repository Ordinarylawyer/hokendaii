// Excel（.xlsx）のセルに値を書き込む小さな道具。数式・書式・入力規則はそのまま残す。
// 利用者が読み込ませた共通書式に書き込むために使う。DOM を使わないので、テストからも読める。
// JSZip（site/vendor/jszip.min.js）は呼び出し側から渡す。

const escXml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  // XML 1.0 で使えない制御文字を除く（改行・タブは残す）
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

// XML の文字参照を 1 回の置換で戻す（&amp; を先に戻すと「&amp;lt;」が「<」になる二重の戻しになるため）
const XML_ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const unescXml = (s) => String(s).replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9A-Fa-f]+);/g, (all, e) => {
  if (e[0] !== '#') return XML_ENT[e];
  const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return Number.isFinite(n) && n <= 0x10ffff ? String.fromCodePoint(n) : all;
});

export const colNum = (c) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
export const colName = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const splitRef = (r) => { const m = /^([A-Z]+)(\d+)$/.exec(r); return { col: colNum(m[1]), row: +m[2] }; };

// 日付（YYYY-MM-DD）→ Excel のシリアル値（1900 年基準）
export function dateSerial(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
}

// 共有数式の参照を、行・列の差だけずらす（$ の付いた部分は動かさない。文字列の中は触らない）
export function shiftFormula(f, dRow, dCol) {
  let out = '', i = 0;
  while (i < f.length) {
    if (f[i] === '"') { const j = f.indexOf('"', i + 1); out += f.slice(i, j + 1); i = j + 1; continue; }
    if (f[i] === "'") { const j = f.indexOf("'", i + 1); out += f.slice(i, j + 1); i = j + 1; continue; }
    const m = /^(\$?)([A-Z]{1,3})(\$?)(\d+)/.exec(f.slice(i));
    const prev = i > 0 ? f[i - 1] : '';
    if (m && !/[A-Za-z0-9_.]/.test(prev) && f[i + m[0].length] !== '(') {
      const c = m[1] ? m[2] : colName(colNum(m[2]) + dCol);
      const r = m[3] ? m[4] : String(+m[4] + dRow);
      out += `${m[1]}${c}${m[3]}${r}`; i += m[0].length; continue;
    }
    out += f[i]; i += 1;
  }
  return out;
}

const cellRe = (ref) => new RegExp(`<c r="${ref}"(?:\\s[^>]*?)?(?:/>|>[\\s\\S]*?</c>)`);

// 書き込む前に、書き込み先が共有数式の元のセルなら、同じ組のセルを普通の数式に直す
function unshare(xml, refs) {
  const masterRe = /<c r="([A-Z]+\d+)"([^>]*)><f t="shared" ref="([^"]+)" si="(\d+)"(?:\/>|>([^<]*)<\/f>)/g;
  const targets = new Set(refs);
  const groups = [];
  let m;
  while ((m = masterRe.exec(xml))) if (targets.has(m[1]) && m[5] !== undefined) groups.push({ master: m[1], si: m[4], formula: m[5] });
  for (const g of groups) {
    const base = splitRef(g.master);
    // 元のセル自身
    xml = xml.replace(new RegExp(`(<c r="${g.master}"[^>]*>)<f t="shared" ref="[^"]+" si="${g.si}">([^<]*)</f>`), `$1<f>$2</f>`);
    // 同じ組の他のセル
    xml = xml.replace(new RegExp(`<c r="([A-Z]+\\d+)"([^>]*)><f t="shared" si="${g.si}"/>`, 'g'), (all, ref, attrs) => {
      const p = splitRef(ref);
      return `<c r="${ref}"${attrs}><f>${escXml(shiftFormula(unescXml(g.formula), p.row - base.row, p.col - base.col))}</f>`;
    });
  }
  return xml;
}

// writes: [{ cell: 'F8', value: 123 | '文字' | null }]（null は空にする）
export function setCells(xml, writes) {
  xml = unshare(xml, writes.map((w) => w.cell));
  for (const w of writes) {
    const re = cellRe(w.cell);
    const old = re.exec(xml);
    const style = old ? (/\ss="(\d+)"/.exec(old[0]) || [])[1] : undefined;
    const s = style ? ` s="${style}"` : '';
    let cell;
    if (w.value === null || w.value === undefined || w.value === '') cell = `<c r="${w.cell}"${s}/>`;
    else if (typeof w.value === 'number') cell = `<c r="${w.cell}"${s}><v>${w.value}</v></c>`;
    else cell = `<c r="${w.cell}"${s} t="inlineStr"><is><t xml:space="preserve">${escXml(w.value)}</t></is></c>`;
    if (old) { xml = xml.replace(re, cell); continue; }
    // セルがないときは、行の中の正しい位置に入れる（行もなければ作る）
    const { row, col } = splitRef(w.cell);
    const rowRe = new RegExp(`<row r="${row}"([^>]*?)(/>|>([\\s\\S]*?)</row>)`);
    const rm = rowRe.exec(xml);
    if (rm) {
      const inner = rm[3] || '';
      const cells = inner.match(/<c r="[A-Z]+\d+"[\s\S]*?(?:\/>|<\/c>)/g) || [];
      let pos = inner.length;
      let acc = 0;
      for (const c of cells) { const at = inner.indexOf(c, acc); const r = /<c r="([A-Z]+)/.exec(c)[1]; if (colNum(r) > col) { pos = at; break; } acc = at + c.length; }
      const newInner = inner.slice(0, pos) + cell + inner.slice(pos);
      xml = xml.replace(rowRe, `<row r="${row}"${rm[1]}>${newInner}</row>`);
    } else {
      const rows = [...xml.matchAll(/<row r="(\d+)"/g)];
      const next = rows.find((x) => +x[1] > row);
      const newRow = `<row r="${row}">${cell}</row>`;
      xml = next ? xml.slice(0, next.index) + newRow + xml.slice(next.index) : xml.replace('</sheetData>', `${newRow}</sheetData>`);
    }
  }
  return xml;
}

// 数式セルの計算結果（<v>）を取り除く。式そのものは残す
export function dropCachedValues(xml) {
  return xml.replace(/(<c\b[^>]*>)(<f\b[^>]*\/>|<f\b[^>]*>[^<]*<\/f>)(?:<v\/>|<v>[^<]*<\/v>)(<\/c>)/g,
    (all, open, f, close) => `${open.replace(/\st="(?:str|b|e|n)"/, '')}${f}${close}`);
}

// 共通書式などの .xlsx に書き込み、新しい .xlsx（Uint8Array）を返す
//   cellsBySheet: { シート名: [{ cell, value }] }
// シート名 → シートの XML のパス（ないシートは null）
const reEsc = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
async function sheetPath(zip, name) {
  const wb = await zip.file('xl/workbook.xml').async('string');
  const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
  const sm = new RegExp(`<sheet name="${reEsc(escXml(name))}"[^>]*r:id="([^"]+)"`).exec(wb);
  if (!sm) return null;
  const tm = new RegExp(`Id="${sm[1]}"[^>]*Target="([^"]+)"`).exec(rels) || new RegExp(`Target="([^"]+)"[^>]*Id="${sm[1]}"`).exec(rels);
  return tm ? `xl/${tm[1].replace(/^\/?xl\//, '')}` : null;
}

// セルが空か（値がない、または数値の 0。数式のセルは空とみなさない）
export function isBlankCell(xml, ref) {
  const m = cellRe(ref).exec(xml);
  if (!m) return true;
  const c = m[0];
  if (/<f[\s>/]/.test(c) || /<is>/.test(c)) return false;
  const v = /<v>([^<]*)<\/v>/.exec(c);
  if (!v) return true;
  return !/\st="(s|str|inlineStr|b|e)"/.test(c) && Number(v[1]) === 0;
}

// 指定したセルが空でないものを返す（{ シート名: [セル] } → [「シート名!セル」]。シートがないときは「シート名」）
export async function nonBlankCells(JSZip, data, cellsBySheet) {
  const zip = await JSZip.loadAsync(data);
  const out = [];
  for (const [name, refs] of Object.entries(cellsBySheet)) {
    const path = await sheetPath(zip, name);
    if (!path) { out.push(name); continue; }
    const xml = await zip.file(path).async('string');
    for (const r of refs) if (!isBlankCell(xml, r)) out.push(`${name}!${r}`);
  }
  return out;
}

// シートを複製する（「名前(2)」のように、元のシートのすぐ後ろに置く）。書式・式・入力規則・印刷範囲はそのまま写す。
//   プリンターの設定（printerSettings）は写さない（同じ部品を2つのシートで共有できないため）
async function copySheet(zip, srcName, newName, afterName = srcName) {
  let wb = await zip.file('xl/workbook.xml').async('string');
  let rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
  const srcPath = await sheetPath(zip, srcName);
  if (!srcPath) return false;
  const sheetTags = [...wb.matchAll(/<sheet\b[^>]*\/>/g)].map((m) => m[0]);
  const afterIdx = sheetTags.findIndex((t) => t.includes(`name="${escXml(afterName)}"`));
  const srcIdx = sheetTags.findIndex((t) => t.includes(`name="${escXml(srcName)}"`));
  if (afterIdx < 0 || srcIdx < 0) return false;
  const maxSheetId = Math.max(...sheetTags.map((t) => Number(/sheetId="(\d+)"/.exec(t)[1])));
  const maxRid = Math.max(...[...rels.matchAll(/Id="rId(\d+)"/g)].map((m) => Number(m[1])));
  const maxFile = Math.max(...Object.keys(zip.files).map((f) => /^xl\/worksheets\/sheet(\d+)\.xml$/.exec(f)).filter(Boolean).map((m) => Number(m[1])));
  const rid = `rId${maxRid + 1}`, file = `sheet${maxFile + 1}.xml`;
  // シートの XML：選択中の印と、プリンターの設定への参照を外す
  const xml = (await zip.file(srcPath).async('string')).replace(/\stabSelected="1"/g, '').replace(/(<pageSetup\b[^>]*?)\sr:id="[^"]*"/, '$1');
  zip.file(`xl/worksheets/${file}`, xml);
  // ブック：シートの一覧に加え、シートごとの名前（印刷範囲など）の番号をずらして写す
  const insertAt = afterIdx + 1;
  wb = wb.replace(sheetTags[afterIdx], `${sheetTags[afterIdx]}<sheet name="${escXml(newName)}" sheetId="${maxSheetId + 1}" r:id="${rid}"/>`);
  const q = (n) => `'${escXml(n).replace(/'/g, "''")}'`;
  const srcRef = new RegExp(`(?:'${reEsc(escXml(srcName))}'|${reEsc(escXml(srcName))})!`, 'g');
  const copies = [];
  wb = wb.replace(/<definedName\b([^>]*)>([^<]*)<\/definedName>/g, (all, attrs, body) => {
    const m = /localSheetId="(\d+)"/.exec(attrs);
    if (!m) return all;
    const id = Number(m[1]);
    if (id === srcIdx) copies.push(`<definedName${attrs.replace(/localSheetId="\d+"/, `localSheetId="${insertAt}"`)}>${body.replace(srcRef, `${q(newName)}!`)}</definedName>`);
    return id >= insertAt ? `<definedName${attrs.replace(/localSheetId="\d+"/, `localSheetId="${id + 1}"`)}>${body}</definedName>` : all;
  });
  if (copies.length) wb = wb.replace('</definedNames>', `${copies.join('')}</definedNames>`);
  // 開いたときに表示しているシートの番号もずらす
  wb = wb.replace(/activeTab="(\d+)"/, (all, n) => (Number(n) >= insertAt ? `activeTab="${Number(n) + 1}"` : all));
  zip.file('xl/workbook.xml', wb);
  rels = rels.replace('</Relationships>', `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${file}"/></Relationships>`);
  zip.file('xl/_rels/workbook.xml.rels', rels);
  const ct = await zip.file('[Content_Types].xml').async('string');
  zip.file('[Content_Types].xml', ct.replace('</Types>', `<Override PartName="/xl/worksheets/${file}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`));
  return true;
}

// 書き込み先のシートが「名前(n)」（n ≧ 2）で、そのシートがなく、元のシート「名前」があるときは、元のシートを複製して作る
const COPY_NAME = /^(.*)\((\d+)\)$/;

export async function fillWorkbook(JSZip, data, cellsBySheet) {
  const zip = await JSZip.loadAsync(data);
  for (const name of Object.keys(cellsBySheet).sort((a, b) => Number(COPY_NAME.exec(a)?.[2] || 0) - Number(COPY_NAME.exec(b)?.[2] || 0))) {
    const m = COPY_NAME.exec(name);
    if (!m || Number(m[2]) < 2 || await sheetPath(zip, name) || !await sheetPath(zip, m[1])) continue;
    const prev = Number(m[2]) === 2 ? m[1] : `${m[1]}(${Number(m[2]) - 1})`;
    await copySheet(zip, m[1], name, (await sheetPath(zip, prev)) ? prev : m[1]);
  }
  const wb = await zip.file('xl/workbook.xml').async('string');
  const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
  const missing = [];
  for (const [name, writes] of Object.entries(cellsBySheet)) {
    const path = await sheetPath(zip, name);
    if (!path) { missing.push(name); continue; }
    const xml = await zip.file(path).async('string');
    zip.file(path, setCells(xml, writes));
  }
  if (missing.length) throw new Error(`共通書式のシートが見つかりません：${missing.join('、')}（共通書式のファイルか、版を確かめてください）`);
  // 数式セルに残っている前回の計算結果を消す（再計算しない表示ソフトで古い値が見えないようにする）
  for (const path of Object.keys(zip.files).filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/.test(p))) {
    zip.file(path, dropCachedValues(await zip.file(path).async('string')));
  }
  // 開いたときに数式を計算し直させる。計算順序の記録（calcChain）は書き換えたセルと合わなくなるので消す
  let wb2 = wb.includes('<calcPr') ? wb.replace(/<calcPr([^/]*)\/>/, (all, a) => `<calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"/>`) : wb.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>');
  zip.file('xl/workbook.xml', wb2);
  if (zip.file('xl/calcChain.xml')) {
    zip.remove('xl/calcChain.xml');
    zip.file('xl/_rels/workbook.xml.rels', rels.replace(/<Relationship [^>]*Target="calcChain.xml"\/>/, ''));
    const ct = await zip.file('[Content_Types].xml').async('string');
    zip.file('[Content_Types].xml', ct.replace(/<Override PartName="\/xl\/calcChain.xml"[^>]*\/>/, ''));
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

// ---------- 新しい .xlsx を作る（アプリ独自の一覧表用） ----------
// sheets: [{ name, cols: [幅…], rows: [[cell…]…], landscape: true }]
//   cell: null | 文字 | 数 | { v, s }。s は 'title' | 'head' | 'sec' | 'num' | 'numb' | 'text' | 'note' | 'pct' | 'date'
const STYLE_IDS = { text: 1, title: 2, head: 3, sec: 4, num: 5, numb: 6, note: 7, pct: 8, date: 9, coef: 10 };
const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0;\\-#,##0"/><numFmt numFmtId="165" formatCode="yyyy/m/d"/><numFmt numFmtId="166" formatCode="0.0000"/></numFmts>
<fonts count="4"><font><sz val="10"/><name val="Yu Gothic"/><family val="3"/><charset val="128"/></font><font><b/><sz val="10"/><name val="Yu Gothic"/><family val="3"/><charset val="128"/></font><font><b/><sz val="13"/><name val="Yu Gothic"/><family val="3"/><charset val="128"/></font><font><sz val="9"/><color rgb="FF486581"/><name val="Yu Gothic"/><family val="3"/><charset val="128"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9F2F9"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF3D6"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBCCCDC"/></left><right style="thin"><color rgb="FFBCCCDC"/></right><top style="thin"><color rgb="FFBCCCDC"/></top><bottom style="thin"><color rgb="FFBCCCDC"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="11">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="10" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>
<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function sheetXml(sh) {
  const cols = (sh.cols || []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const merges = [];
  const rows = sh.rows.map((row, ri) => {
    const r = ri + 1;
    const cells = (row || []).map((c, ci) => {
      if (c === null || c === undefined || c === '') return '';
      const cell = typeof c === 'object' ? c : { v: c };
      const ref = `${colName(ci + 1)}${r}`;
      if (cell.span) merges.push(`${ref}:${colName(ci + cell.span)}${r}`);
      const s = STYLE_IDS[cell.s || (typeof cell.v === 'number' ? 'num' : 'text')] || 0;
      if (cell.v === null || cell.v === undefined || cell.v === '') return `<c r="${ref}" s="${s}"/>`;
      if (typeof cell.v === 'number') return `<c r="${ref}" s="${s}"><v>${cell.v}</v></c>`;
      return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${escXml(cell.v)}</t></is></c>`;
    }).join('');
    return `<row r="${r}">${cells}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${rows}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<printOptions horizontalCentered="1"/><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${sh.landscape === false ? 'portrait' : 'landscape'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}

export async function buildWorkbook(JSZip, sheets) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${escXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  zip.file('xl/styles.xml', STYLES_XML);
  sheets.forEach((s, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

// ---------- 既存の .xlsx を読む ----------
// { シート名: { 'F8': { v, f } } }。v は値（数・文字・真偽。数式のセルは保存されている計算結果。なければ null）、f は数式（なければ null）
const XML_UNESC = (s) => unescXml(s);
function sharedStrings(xml) {
  if (!xml) return [];
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => [...m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => XML_UNESC(t[1])).join(''));
}
function parseCells(xml, sst) {
  const out = {};
  const shared = new Map();   // 共有数式：si → { ref, f }
  for (const m of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = m[1], body = m[2] || '';
    const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
    if (!ref) continue;
    const t = /\bt="([^"]+)"/.exec(attrs)?.[1] || 'n';
    let f = null;
    const fm = /<f\b([^>]*)(?:\/>|>([\s\S]*?)<\/f>)/.exec(body);
    if (fm) {
      const si = /\bsi="(\d+)"/.exec(fm[1])?.[1];
      if (fm[2] !== undefined && fm[2] !== '') {
        f = XML_UNESC(fm[2]);
        if (si !== undefined) shared.set(si, { ref, f });
      } else if (si !== undefined && shared.has(si)) {
        const base = shared.get(si);
        const [, bc, br] = /^([A-Z]+)(\d+)$/.exec(base.ref);
        const [, cc, cr] = /^([A-Z]+)(\d+)$/.exec(ref);
        f = shiftFormula(base.f, Number(cr) - Number(br), colNum(cc) - colNum(bc));
      }
    }
    let v = null;
    if (t === 'inlineStr') v = [...body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((x) => XML_UNESC(x[1])).join('');
    else {
      const vm = /<v>([\s\S]*?)<\/v>/.exec(body);
      if (vm) {
        if (t === 's') v = sst[Number(vm[1])] ?? '';
        else if (t === 'str' || t === 'e') v = t === 'e' ? null : XML_UNESC(vm[1]);
        else if (t === 'b') v = vm[1] === '1';
        else v = Number(vm[1]);
      }
    }
    if (v === '' ) v = null;
    if (v !== null || f) out[ref] = { v, f };
  }
  return out;
}
export async function readSheets(JSZip, data, names) {
  const zip = await JSZip.loadAsync(data);
  const sst = sharedStrings(await zip.file('xl/sharedStrings.xml')?.async('string'));
  const out = {};
  for (const name of names) {
    const path = await sheetPath(zip, name);
    out[name] = path ? parseCells(await zip.file(path).async('string'), sst) : null;
  }
  return out;
}

// Excel の日付の値（シリアル値）→ 'YYYY-MM-DD'
export function serialDate(n) {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 1) return '';
  const t = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
  return t.toISOString().slice(0, 10);
}
