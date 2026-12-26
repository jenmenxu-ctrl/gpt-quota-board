#!/bin/bash
set -euo pipefail

ROOT="/Users/ovo/Desktop/ANT/gpt-quota-board"
APP_DIR="/Users/ovo/Desktop/GPT 额度管家.app"
BIN_OUT="$ROOT/scripts/GPTQuotaBoard"

echo "1) Generating porcelain icon matching AURA 素白医美..."
python3 "$ROOT/scripts/build_med_style_icon.py"

echo "2) Compiling native Swift launcher..."
/usr/bin/swiftc -O "$ROOT/scripts/launcher.swift" -o "$BIN_OUT"

echo "3) Assembling $APP_DIR ..."
rm -rf "$APP_DIR"
mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources/app"

cp "$BIN_OUT" "$APP_DIR/Contents/MacOS/GPTQuotaBoard"
chmod +x "$APP_DIR/Contents/MacOS/GPTQuotaBoard"
cp "$ROOT/assets/AppIcon.icns" "$APP_DIR/Contents/Resources/AppIcon.icns"
cp "$ROOT/server.mjs" "$APP_DIR/Contents/Resources/app/server.mjs"
cp -R "$ROOT/public" "$APP_DIR/Contents/Resources/app/public"

cat > "$APP_DIR/Contents/Info.plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>zh_CN</string>
  <key>CFBundleDisplayName</key>
  <string>GPT 额度管家</string>
  <key>CFBundleExecutable</key>
  <string>GPTQuotaBoard</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>local.antigravity.gpt-quota-board</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>GPT 额度管家</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
</dict>
</plist>
EOF

echo "4) Ad-hoc signing and refreshing Finder cache..."
/usr/bin/codesign --force --deep --sign - "$APP_DIR"
touch "$APP_DIR"

echo "Done: $APP_DIR"
