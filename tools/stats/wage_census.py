# 厚生労働省「賃金構造基本統計調査」の一般労働者・産業計・企業規模計（10人以上）・民営事業所の
# 男女別・学歴別・年齢階級別の「きまって支給する現金給与額」「年間賞与その他特別給与額」を data/wage_census.json にする。
# アプリは外部に通信しないので、数値はリポジトリに持つ。この台本はデータを作る・新しい年を足すときだけ使う。
#
# 使い方:
#   1. e-Stat（政府統計の総合窓口）の「賃金構造基本統計調査 > 各年 > 一般労働者 > 産業大分類」の
#      表番号1「（学歴、）年齢階級別きまって支給する現金給与額、所定内給与額及び年間賞与その他特別給与額（産業計・産業別）」を、
#      下の YEARS の statInfId で落とす（https://www.e-stat.go.jp/stat-search/file-download?statInfId=...&fileKind=...）
#      .xls は LibreOffice で .xlsx にして、<年>.xlsx の名前で置く
#   2. python3 tools/stats/wage_census.py <フォルダ> > data/wage_census.json
#   3. node tools/build-data.mjs
#
# 出典の扱い: e-Stat の利用規約（政府標準利用規約に準拠）に従い、出典を記載する。
#   数値データは著作権の対象ではないが、どの表のどの値かを後から確かめられるよう、年ごとに統計表ID と公開日を持つ。
import json
import re
import sys
import unicodedata
from pathlib import Path

import openpyxl

ESTAT = 'https://www.e-stat.go.jp/stat-search/file-download?statInfId={}&fileKind={}'
# 年: (和暦, 統計表ID, fileKind, e-Stat の公開（更新）日)
YEARS = {
    2009: ('平成21年', '000007214289', 0, '2010-02-24'),
    2010: ('平成22年', '000008278863', 0, '2011-02-22'),
    2011: ('平成23年', '000012740223', 0, '2012-02-22'),
    2012: ('平成24年', '000015981178', 0, '2013-02-21'),
    2013: ('平成25年', '000023602360', 0, '2014-02-20'),
    2014: ('平成26年', '000026308307', 0, '2015-02-19'),
    2015: ('平成27年', '000028996409', 0, '2016-02-18'),
    2016: ('平成28年', '000031226663', 0, '2017-02-22'),
    2017: ('平成29年', '000031559750', 0, '2018-02-28'),
    2018: ('平成30年', '000031683036', 0, '2019-03-29'),
    2019: ('令和元年', '000031919751', 0, '2020-09-15'),
    2020: ('令和2年', '000032069350', 0, '2021-05-21'),
    2021: ('令和3年', '000032182871', 4, '2022-03-25'),
    2022: ('令和4年', '000040029100', 4, '2023-03-17'),
    2023: ('令和5年', '000040163660', 4, '2024-03-27'),
    2024: ('令和6年', '000040247773', 4, '2025-03-17'),
    2025: ('令和7年', '000040420843', 4, '2026-03-24'),
}
SEXES = {'男女計': 'all', '男': 'male', '女': 'female'}
EDUS = {
    '学歴計': 'all', '中学': '中学', '中学卒': '中学', '高校': '高校', '高校卒': '高校', '専門学校': '専門学校',
    '高専・短大': '高専・短大', '高専・短大卒': '高専・短大', '大学': '大学', '大学院': '大学院', '大学・大学院卒': '大学・大学院',
    '不明': None,
}
AGES = ['-19', '20-24', '25-29', '30-34', '35-39', '40-44', '45-49', '50-54', '55-59', '60-64', '65-69', '70-']


def norm(s):
    s = unicodedata.normalize('NFKC', s)
    return re.sub(r'\s+', '', s)


def age_key(p):
    m = re.fullmatch(r'~(\d+)歳?', p)
    if m:
        return f'-{m.group(1)}'
    m = re.fullmatch(r'(\d+)~(\d+)歳?', p)
    if m:
        return f'{m.group(1)}-{m.group(2)}'
    m = re.fullmatch(r'(\d+)歳?~', p)
    if m:
        return f'{m.group(1)}-'
    return None


def num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def parse(ws):
    text = ' '.join(norm(c) for r in ws.iter_rows(max_row=15, values_only=True) for c in r if isinstance(c, str))
    if '民営事業所' not in text or '企業規模計(10人以上)' not in text:
        return None
    data = {}
    sex = edu = None
    for row in ws.iter_rows(values_only=True):
        cells = list(row)
        for i, c in enumerate(cells):
            if not isinstance(c, str) or not c.strip():
                continue
            vals = [x for x in cells[i + 1:] if x is not None and not (isinstance(x, str) and not x.strip())]
            nums = []
            for x in vals:
                if not num(x):
                    break
                nums.append(x)
            parts = [norm(p) for p in c.split('\n') if norm(p)]
            if not any(p in SEXES or p in EDUS or age_key(p) for p in parts):
                continue   # 行の頭の符号（A1N11 など）は飛ばす
            age = None
            for p in parts:
                if p in SEXES:
                    sex = SEXES[p]
                elif p in EDUS:
                    edu = EDUS[p]
                    age = 'all'
                elif age_key(p):
                    age = age_key(p)
            if age and len(nums) >= 8 and sex and edu:
                # 企業規模計の欄：年齢, 勤続年数, 所定内実労働時間数, 超過実労働時間数, きまって支給する現金給与額, 所定内給与額, 年間賞与その他特別給与額, 労働者数
                monthly, bonus = nums[4], nums[6]
                data.setdefault(sex, {}).setdefault(edu, {}).setdefault(age, [monthly, bonus])
            break
    return data


def main(folder):
    folder = Path(folder)
    tables = []
    for year, (era, sid, kind, published) in sorted(YEARS.items()):
        f = folder / f'{year}.xlsx'
        if not f.exists():
            sys.exit(f'{f} がありません')
        wb = openpyxl.load_workbook(f, data_only=True, read_only=True)
        ws = wb.worksheets[0]
        d = parse(ws)
        if not d:
            sys.exit(f'{year}: 民営事業所・企業規模計（10人以上）の表として読めません')
        for s in ('all', 'male', 'female'):
            if s not in d or 'all' not in d[s]:
                sys.exit(f'{year}: {s} の学歴計がありません')
            for e, ages in d[s].items():
                # 該当者がいない年齢階級（高専・短大の～19歳など）は表に数値がないので、その年齢階級を持たない
                if 'all' not in ages or not any(a in ages for a in AGES):
                    sys.exit(f'{year} {s} {e}: 年齢計か年齢階級がありません')
        tables.append({
            'year': year,
            'label': f'{era}賃金構造基本統計調査',
            'published': published,
            'file': ESTAT.format(sid, kind),
            'edus': [e for e in d['all'] if e != 'all'],
            'data': d,
        })
    doc = {
        '_meta': {
            'title': '賃金構造基本統計調査（一般労働者・産業計・企業規模計（10人以上）・民営事業所。男女別・学歴別・年齢階級別）',
            'source': '厚生労働省「賃金構造基本統計調査」（各年）表番号1（政府統計の総合窓口(e-Stat)）',
            'source_url': 'https://www.e-stat.go.jp/stat-search/files?page=1&toukei=00450091&tstat=000001011429',
            'terms': '政府統計の総合窓口(e-Stat)利用規約（政府標準利用規約準拠）。出典を記載して利用する。',
            'note': '各値は [きまって支給する現金給与額（月額・千円）, 年間賞与その他特別給与額（千円）]。年収＝きまって支給する現金給与額×12＋年間賞与その他特別給与額。年齢の all は年齢計（全年齢）、学歴の all は学歴計。令和2年から学歴の区分（専門学校・大学・大学院を分ける）と推計の方法が変わった。published は e-Stat の公開（更新）日。',
            'tool': 'tools/stats/wage_census.py',
        },
        'ages': ['all'] + AGES,
        'tables': tables,
    }
    json.dump(doc, sys.stdout, ensure_ascii=False, separators=(',', ':'))
    sys.stdout.write('\n')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '.')
