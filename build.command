#!/bin/zsh
set -eu
cd "${0:A:h}"
[[ "$(node -p 'process.platform+"-"+process.arch+"-"+process.versions.node.split(".")[0]')" = darwin-arm64-24 ]] || { echo 'Use Node 24 for Apple silicon'; exit 1; }
a='dist/Pulse Studio.app'
b="$a/Contents"
s="$b/Resources/studio"
[[ ! -e "$a" ]] || { echo "Move the previous dist app before rebuilding."; exit 1; }
mkdir -p "$b/MacOS" "$s"
cp Info.plist "$b/"
cp Pulse.icns "$b/Resources/"
cp README.md FILMS.md 'Setup on another Mac.command' dist/
swiftc launcher.swift -o "$b/MacOS/Pulse"
git archive HEAD studio | tar -x -C "$b/Resources"
cp "$(command -v node)" "$s/bin/node"
curl -fsSL "https://raw.githubusercontent.com/nodejs/node/$(node -v)/LICENSE" -o "$b/Resources/NODE-LICENSE.txt"
(cd "$s" && npm ci --ignore-scripts && python3.12 -m pip install --only-binary=:all: --no-compile --target packages numpy==2.5.5 pillow==12.3.0)
codesign --force --sign - "$a"
