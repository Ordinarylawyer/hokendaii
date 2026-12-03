# 厚生労働省「簡易生命表」の男女別・年齢別の平均余命を data/life_tables.json にする。
# アプリは外部に通信しないので、数値はリポジトリに持つ。この台本はデータを作る・新しい年を足すときだけ使う。
#
# 使い方:
#   1. 各年の簡易生命表（男・女の2シート）の Excel を厚生労働省のページから落とす（下の YEARS の file）
#      .xls は LibreOffice で .xlsx にしておく（soffice --headless --convert-to xlsx）
#   2. python3 tools/stats/life_tables.py <xlsx を置いたフォルダ> > data/life_tables.json
#   3. node tools/build-data.mjs
#
# 出典の扱い: e-Stat・厚生労働省の利用規約（政府標準利用規約に準拠）に従い、出典を記載する。
#   数値データは著作権の対象ではないが、どの表のどの値かを後から確かめられるよう、年ごとに URL と公表日を持つ。
import json
import re
import sys
from pathlib import Path

import openpyxl

BASE = 'https://www.mhlw.go.jp/toukei/saikin/hw/life/'
# 年: (和暦, ページ, 落とすファイル, 公表日（報道発表資料の日付）)
YEARS = {
    2008: ('平成20年', 'life08/', 'xls/seimei.xls', '2009-07-16'),
    2009: ('平成21年', 'life09/', 'xls/seimei.xls', '2010-07-26'),
    2010: ('平成22年', 'life10/', 'xls/seimei.xls', '2011-07-27'),
    2011: ('平成23年', 'life11/', 'dl/life11-11.xls', '2012-07-26'),
    2012: ('平成24年', 'life12/', 'dl/life12-11.xls', '2013-07-25'),
    2013: ('平成25年', 'life13/', 'dl/life13-11.xls', '2014-07-31'),
    2014: ('平成26年', 'life14/', 'dl/life14-12.xls', '2015-07-30'),
    2015: ('平成27年', 'life15/', 'dl/life15-12.xls', '2016-07-27'),
    2016: ('平成28年', 'life16/', 'xls/life16-12.xls', '2017-07-27'),
    2017: ('平成29年', 'life17/', 'xls/life17-12.xls', '2018-07-20'),
    2018: ('平成30年', 'life18/', 'xls/life18-12.xls', '2019-07-30'),
    2019: ('令和元年', 'life19/', 'xlsx/life19-12.xlsx', '2020-07-31'),
    2020: ('令和2年', 'life20/', 'xls/life20-12.xlsx', '2021-07-30'),
    2021: ('令和3年', 'life21/', 'xls/life21-12.xlsx', '2022-07-29'),
    2022: ('令和4年', 'life22/', 'xls/life22-12.xlsx', '2023-07-28'),
    2023: ('令和5年', 'life23/', 'xls/life23-12.xlsx', '2024-07-26'),
    2024: ('令和6年', 'life24/', 'xls/life24-12.xlsx', '2025-07-25'),
    2025: ('令和7年', 'life25/', 'xls/life25-12.xlsx', '2026-07-24'),
}
MAX_AGE = 105


def num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def parse_sheet(ws):
    """年齢（年）ごとの平均余命 ex を返す。

    表の形は年によって違う（週・月の行が先にある、左右2段組み、年齢が「5年」の文字列 など）。
    1行の中を左から見て「年齢・（印）・数値6個（nqx, lx, ndx, nLx, Tx, ex）」のまとまりを拾う。
    左端の段は「（年）」の印か「0年」から後を年単位とし、右の段は初めから年単位とする。
    """
    ex = {}
    started = False
    for row in ws.iter_rows(values_only=True):
        cells = list(row)
        i = 0
        block = 0
        while i < len(cells):
            c = cells[i]
            age = None
            mark = ''
            if isinstance(c, str) and re.fullmatch(r'\s*(\d+)年\s*', c):
                age = int(re.fullmatch(r'\s*(\d+)年\s*', c).group(1))
                mark = '年'
            elif num(c) and float(c).is_integer():
                age = int(c)
            if age is None:
                i += 1
                continue
            j = i + 1
            if j < len(cells) and isinstance(cells[j], str):
                mark = cells[j].strip() or mark
                j += 1
            vals = []
            while j < len(cells) and len(vals) < 6:
                if cells[j] is None:
                    j += 1
                    continue
                if not num(cells[j]):
                    break
                vals.append(cells[j])
                j += 1
            if len(vals) == 6:
                if block == 0 and not started and mark in ('（年）', '年') and age == 0:
                    started = True
                yearly = started if block == 0 else True
                if mark in ('（週）', '（月）'):
                    yearly = False
                if yearly and 0 <= age <= MAX_AGE:
                    ex.setdefault(age, vals[5])
                block += 1
                i = j
            else:
                i += 1
    return ex


def main(folder):
    folder = Path(folder)
    tables = []
    for year, (era, page, file, published) in sorted(YEARS.items()):
        stem = Path(file).stem
        hits = sorted(folder.glob(f'*{stem}.xlsx'))
        hits = [h for h in hits if h.name.startswith(f'{year % 100:02d}_')] or hits
        if not hits:
            sys.exit(f'{year} の表 ({stem}.xlsx) が見つかりません')
        wb = openpyxl.load_workbook(hits[0], data_only=True)
        out = {}
        for ws in wb.worksheets:
            sex = 'male' if '（男）' in ws.title else 'female' if '（女）' in ws.title else None
            if not sex:
                continue
            ex = parse_sheet(ws)
            missing = [a for a in range(MAX_AGE + 1) if a not in ex]
            if missing:
                sys.exit(f'{year} {sex}: 年齢 {missing[:5]} の平均余命が読めません')
            arr = [ex[a] for a in range(MAX_AGE + 1)]
            if any(arr[a] < arr[a + 1] - 1 for a in range(MAX_AGE)):
                sys.exit(f'{year} {sex}: 平均余命の並びがおかしいです')
            out[sex] = arr
        if set(out) != {'male', 'female'}:
            sys.exit(f'{year}: 男女の表がそろいません')
        tables.append({
            'year': year,
            'label': f'{era}簡易生命表',
            'published': published,
            'url': BASE + page,
            'file': BASE + page + file,
            'male': out['male'],
            'female': out['female'],
        })
    doc = {
        '_meta': {
            'title': '簡易生命表（男女別・年齢別の平均余命）',
            'source': '厚生労働省「簡易生命表」（各年）',
            'source_url': BASE,
            'terms': '政府統計の総合窓口(e-Stat)利用規約・厚生労働省ホームページの利用規約（政府標準利用規約準拠）。出典を記載して利用する。',
            'note': '年齢は0歳から105歳まで（105歳は「105歳以上」の値）。単位は年。公表日は報道発表資料の日付。',
            'tool': 'tools/stats/life_tables.py',
        },
        'tables': tables,
    }
    json.dump(doc, sys.stdout, ensure_ascii=False, indent=1)
    sys.stdout.write('\n')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '.')
