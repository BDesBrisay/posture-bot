#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
test_dir=$(mktemp -d "${TMPDIR:-/tmp}/posture-mac-test.XXXXXX")
trap 'rm -r "$test_dir"' EXIT

ditto -x -k dist/posture-bot-macos.zip "$test_dir"
app="$test_dir/Posture Bot.app"
binary="$app/Contents/MacOS/PostureBot"
codesign --verify --deep --strict "$app"
lipo "$binary" -verify_arch arm64 x86_64
test "$(plutil -extract LSUIElement raw "$app/Contents/Info.plist")" = true

# Exercise the production menu and packaged engine with isolated defaults and a fixture camera.
# The probe runs with the same hardened runtime and entitlements as the release.
plutil -replace CFBundleIdentifier -string com.bdesbrisay.posturebot.tests "$app/Contents/Info.plist"
if [[ -n "${POSTURE_BOT_TEST_PHOTO:-}" ]]; then
  cp "$POSTURE_BOT_TEST_PHOTO" "$app/Contents/Resources/person.jpg"
fi
xcrun swiftc -O apps/macos/{Camera,Companion,Engine,Indicator,WeekChart,Updater}.swift tests/MacChecks.swift -o "$binary"
codesign --force --sign - --options runtime --entitlements apps/macos/entitlements.plist "$app"
"$binary"
