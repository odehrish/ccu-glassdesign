#!/bin/sh
set -e
cd "$(dirname "$0")"
VERSION=$(node -p "require('./package.json').version")
npm run build
OUT=build/pkg
rm -rf build/pkg
mkdir -p "$OUT/addon/www" "$OUT/addon/rc.d"
cp -R dist/. "$OUT/addon/www/"
cp addon/update_script "$OUT/update_script"
cp addon/rc.d/glassdesign "$OUT/addon/rc.d/glassdesign"
echo "$VERSION" > "$OUT/addon/VERSION"
chmod 755 "$OUT/update_script" "$OUT/addon/rc.d/glassdesign"
tar -C "$OUT" -czf "ccu-glassdesign-$VERSION.tar.gz" update_script addon
echo "ccu-glassdesign-$VERSION.tar.gz"
