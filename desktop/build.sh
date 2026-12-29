#!/bin/sh
# Builds "desktop/build/Personal OS.app" around the server binary. Does not install it.
# SERVER_BIN=/path overrides the default ./fabian-os at the repo root.
set -e
cd "$(dirname "$0")"
server="${SERVER_BIN:-../fabian-os}"
[ -x "$server" ] || { echo "No server binary at $server (run npm run build first)" >&2; exit 1; }

app="build/Personal OS.app"
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/en.lproj" "$app/Contents/Resources/es.lproj"  # system panels in both languages
swiftc -O -target "$(uname -m)-apple-macos14.0" main.swift -o "$app/Contents/MacOS/Personal OS"
strip -x "$app/Contents/MacOS/Personal OS"
cp Info.plist "$app/Contents/Info.plist"
# Service workers (the offline copy) only run on the hosts listed there: OS_HOST, or the server the installed app uses.
host="${OS_HOST:-$(defaults read local.fabian.os serverURL 2>/dev/null | sed -E 's#^https?://##; s#[:/].*##' || true)}"
[ -z "$host" ] || plutil -insert WKAppBoundDomains.0 -string "$host" "$app/Contents/Info.plist"
cp AppIcon.icns "$app/Contents/Resources/AppIcon.icns"
cp "$server" "$app/Contents/Resources/fabian-os"

identity=$(security find-identity -v -p codesigning | awk '/^ *1\)/ {print $2}')
codesign --force --sign "${identity:--}" "$app/Contents/Resources/fabian-os"
codesign --force --sign "${identity:--}" "$app"
codesign --verify --deep --strict "$app"
echo "$app ($(du -sh "$app" | cut -f1 | tr -d ' '))"
