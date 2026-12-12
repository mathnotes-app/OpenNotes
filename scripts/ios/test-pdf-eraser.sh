#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
ink=node_modules/@mathnotes/mobile-ink
skia=node_modules/@shopify/react-native-skia
headers="$skia/cpp/skia"
libs="$skia/libs/apple"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
clang++ -std=c++20 -O2 -fno-rtti -I "$ink/cpp" -I "$headers" -I "$headers/modules/pathops/include" \
  "$ink"/cpp/*.cpp "$ink/ios/MobileInkModule/MobileInkPdfInk.mm" scripts/ios/pdf-eraser.cpp \
  "$libs/libskia.xcframework/macos-arm64_x86_64/libskia.a" \
  "$libs/libpathops.xcframework/macos-arm64_x86_64/libpathops.a" \
  -framework Metal -framework ApplicationServices -framework CoreGraphics -framework CoreText \
  -framework Foundation -framework QuartzCore -framework ImageIO -o "$work/verify"
"$work/verify"
