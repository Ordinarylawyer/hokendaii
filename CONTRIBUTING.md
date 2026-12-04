# 誤りの報告・修正の提案のしかた

## 報告・提案（Issue）

- 計算の誤りは、アプリの結果の下にある「この計算の誤りを報告」から Issue を作ってください。給付の種類・費目・選んだ案などが「対象」欄に入った状態で開きます。
- 機能や画面の改善は「改善を提案」から Issue を作ってください。
- どちらも GitHub のアカウントが要ります。
- **事件の当事者名・事件番号など、個別の事件を特定できる情報は書かないでください。** 入力を添えるときは、アプリの「名前等を消した JSON を保存」で保存したファイルを、開いて中身を確かめてから添付してください。見出し・メモ・内訳のメモを消しますが、金額や日付は残ります。

## 何を直すか（どのファイルを直すか）

| 直したいもの | 直すファイル |
|---|---|
| 計算（費目拘束・過失相殺の先後・充当・代位・遅延損害金など） | `site/js/engine/engine.mjs` |
| 計算のテスト（判例の数字の再現など） | `tests/engine.mjs` |
| 画面の「設例を開く」の設例（入力と期待値） | `site/js/app/examples.mjs`（`tests/examples.mjs` が期待値どおりかを確かめる） |
| 入力画面・結果の表示 | `site/js/app/main.mjs`・`site/js/app/model.mjs`、`site/css/app.css` |
| 図 | `site/js/app/charts.mjs` |
| 共通書式に沿った入力（事案の概要・治療費等・損害項目）と、その計算 | `site/js/app/detail.mjs` |
| 入力済みの共通書式の読み込み（相手方の主張） | `site/js/app/kyotsu-read.mjs`（Excel を読むのは `site/js/app/xlsx.mjs` の `readSheets`） |
| アプリ独自の損害額一覧表（Excel） | `site/js/app/sheet.mjs`（Excel を組み立てるのは `site/js/app/xlsx.mjs` の `buildWorkbook`） |
| 共通書式への書き出し（どのセルに何を書くか） | `site/js/app/kyotsu.mjs`（Excel の読み書きは `site/js/app/xlsx.mjs`、空の共通書式をブラウザに覚えるのは `site/js/app/store.mjs`。テストは `tests/kyotsu.mjs`） |
| アイコン・ソーシャルプレビュー | `tools/icon/icon.svg`・`social-preview.svg` を直し、`sh tools/render-images.sh` で PNG を作り直す |
| 判例・条文・未解決の論点・自賠責の保険金額・法定利率 | `data/*.json` を直してから `node tools/build-data.mjs` で `site/js/data.mjs` を作り直す（作り直していないとテストが失敗する） |
| 簡易生命表（平均余命） | 新しい年の表が公表されたら（毎年7月ごろ）、`tools/stats/life_tables.py` の `YEARS` にその年（ページ・ファイル・公表日）を足し、各年の Excel を落として `python3 tools/stats/life_tables.py <フォルダ> > data/life_tables.json`、`node tools/build-data.mjs`。数値は厚生労働省「簡易生命表」による（出典を記載） |
| 赤い本の基準 | 新しい版が出たら、`data/akai_hon.json` の版・頁・数値をその版から写し直し（入れるのは計算に使う基準額だけ。解説の本文は入れず、画面にも表の形では出さない。版と頁を出典として明記する）、`node tools/build-data.mjs`。`tests/akai.mjs` の表の見方の例も確かめる |
| 賃金センサス | 新しい年の結果が e-Stat に公開されたら（毎年3月ごろ）、`tools/stats/wage_census.py` の `YEARS` にその年（一般労働者 > 産業大分類 の表番号1 の統計表ID・公開日）を足し、Excel を `<年>.xlsx` として落として `python3 tools/stats/wage_census.py <フォルダ> > data/wage_census.json`、`node tools/build-data.mjs`。数値は厚生労働省「賃金構造基本統計調査」による（出典を記載） |
| 計算の考え方 | `docs/spec.md`（計算を変えるときは一緒に直す） |

## 手順（Pull Request）

1. 上のファイルを直します。計算を変えるときは、`tests/engine.mjs` か `site/js/app/examples.mjs` に設例を足し、期待する額を 1 円単位で書きます。
2. `node tests/run.mjs` を実行し、最後に `ALL PASS` と出ることを確かめます（Node.js 18 以上。依存パッケージはありません）。
3. Pull Request を作ります。計算を変えるときは、根拠（条文・判例・文献と頁、確認した日）を書いてください。

## 守ってほしいこと

- **外部との通信をしない**：アプリは入力をブラウザの外に出さないことを約束しています。`fetch`・`XMLHttpRequest`・`WebSocket` などの通信、`localStorage` などの保存（例外は `store.mjs` が空の共通書式を IndexedDB に覚えることだけ）、外部のスクリプト・スタイル・フォントの読み込みは加えないでください（`tests/privacy.mjs` が検査します）。CSP で `style` 属性も使えないので、色などは CSS のクラスか SVG の属性で付けてください。
- **依存パッケージを増やさない**：例外は `site/vendor/` の JSZip（共通書式の読み書き用。ライセンス文を同じフォルダに置いています）だけです。ビルドなしで、`site/` を置くだけで動く形を保ちます（ES モジュールを使うため、手元で試すときは `site/` を簡単な Web サーバーで開いてください。例：`python3 -m http.server -d site`）。
- **共通書式をリポジトリに入れない**：共通書式は利用者が裁判所ウェブサイトから取得して読み込ませる前提です。手元で試すときは `tests/local/kyotsu.xlsx` に置いてください（`.gitignore` 済み）。
- **実在の事件のデータ・公刊されていない資料を入れない**：テストの設例は、架空の数字か、公刊された判決・判例解説に示された数字で書いてください。根拠には、条文・判例・公刊物だけを挙げてください。
