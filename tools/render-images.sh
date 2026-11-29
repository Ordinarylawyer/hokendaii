#!/bin/sh
# アイコンとリンクのカードの画像（PNG）を SVG から作る。公開（.github/workflows/pages.yml）のときに実行する。
# 必要なもの：rsvg-convert（librsvg2-bin）と Noto Sans CJK JP（fonts-noto-cjk）
set -e
cd "$(dirname "$0")/.."
rsvg-convert -w 1280 -h 640 tools/og-image.svg -o site/og-image.png
rsvg-convert -w 32 -h 32 site/favicon.svg -o site/favicon-32.png
rsvg-convert -w 180 -h 180 -b '#004878' site/favicon.svg -o site/apple-touch-icon.png
echo "site/og-image.png・favicon-32.png・apple-touch-icon.png を作りました。"
