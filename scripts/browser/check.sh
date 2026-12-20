#!/bin/sh
# hotty-surf's page in Chromium (make browser): hello built by `hotty-surf
# build -wasm` (TinyGo) and served statically, then `hotty-surf serve` on a
# new hello app outside the repository, with a Go, a css and a failed save.
# A second static build checks a stage with browser navigation.
# Screenshots go to .shots/browser. Needs node and Playwright's Chromium
# (npx playwright-core install chromium-headless-shell, once).
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
GO=${GO:-go}
NODE=${NODE:-node}
out="$root/.shots/browser"
rm -rf "$out"
mkdir -p "$out"
# Also check canvas feedback in WebKit and Firefox when installed.
$NODE "$root/scripts/browser/canvas.mjs"
cd "$root"
$GO build -o bin/hotty-surf ./cmd/hotty-surf

# Exercise the CLI's actual starter app in a temporary module.
mod=$(mktemp -d)
trap 'rm -rf "$mod"' EXIT
"$root/bin/hotty-surf" new "$mod/hello"
cp go.sum "$mod/hello/"
(cd "$mod/hello" && GOFLAGS=-mod=mod GOPROXY=off $GO mod tidy)
"$root/bin/hotty-surf" build -wasm -o "$out/dist" "$mod/hello"
$NODE scripts/browser/release.mjs "$out/dist" "$out/release.png"
"$root/bin/hotty-surf" build -wasm -o "$out/panes" surfstage/examples/panes
$NODE scripts/browser/release.mjs "$out/panes" "$out/panes.png" panes
$NODE scripts/browser/serve.mjs "$root/bin/hotty-surf" "$mod/hello" "$out"
