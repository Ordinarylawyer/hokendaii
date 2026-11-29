#!/bin/sh
# アイコン・ソーシャルプレビューの PNG を SVG（tools/icon/）から作り直す。
# アイコンや画像の文言を変えたときに手元で実行し、できた PNG もコミットする。
# 必要なもの：rsvg-convert（librsvg）と Noto Sans CJK JP
set -e
cd "$(dirname "$0")/.."
cp tools/icon/icon.svg site/favicon.svg
rsvg-convert -w 32 -h 32 tools/icon/icon.svg -o site/favicon-32.png
rsvg-convert -w 180 -h 180 -b '#004878' tools/icon/icon.svg -o site/apple-touch-icon.png
(cd tools/icon && rsvg-convert -w 1280 -h 640 social-preview.svg -o social-preview.png)
cp tools/icon/social-preview.png site/og-image.png
echo "site/favicon.svg・favicon-32.png・apple-touch-icon.png・og-image.png と tools/icon/social-preview.png を作りました。"
