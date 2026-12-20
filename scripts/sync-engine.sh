#!/usr/bin/env bash
# Sync the pinned engine into src/engine/pkg/ (design D1): fetch the pin,
# check it out, build the wasm facade, and install the pkg output.
#
# The checkout lives in build/engine/ so cargo's incremental state survives
# between syncs; the build output src/engine/pkg/ is gitignored. The pin
# must be reachable from the repo's branches — a commit that exists only as
# an unpushed detached HEAD elsewhere cannot be resolved here.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
pin_file="$root/engine-pin.json"
work="$root/build/engine"
out="$root/src/engine/pkg"

if [ ! -f "$pin_file" ]; then
  echo "error: engine-pin.json not found at $pin_file" >&2
  exit 1
fi

repo="${LORCANA_ENGINE_SOURCE:-$(node -p "require('$pin_file').repo")}"
commit="$(node -p "require('$pin_file').commit")"

# Fetch sources: the canonical repo first, then the sibling checkout when
# present — the pin may temporarily sit on engine main before it is pushed,
# and local dev must still resolve it. CI fetches only the URL, which fails
# loudly until the pin is pushed (correct behaviour for an unpublished pin).
fetch_all() {
  local namespace="$1" source="$2"
  git -C "$work" fetch --no-tags --prune "$source" "+refs/heads/*:refs/remotes/sync/$namespace/*" 2>/dev/null || true
}

if [ -d "$work/.git" ]; then
  fetch_all url "$repo"
  fetch_all sibling "$root/../rust-lorcana-core"
else
  rm -rf "$work"
  git clone --no-checkout "$repo" "$work"
  fetch_all url "$repo"
  fetch_all sibling "$root/../rust-lorcana-core"
fi

if ! git -C "$work" cat-file -e "${commit}^{commit}" 2>/dev/null; then
  echo "error: pinned commit $commit not found in $repo" >&2
  echo "       push the engine commit (or fix engine-pin.json) and retry" >&2
  exit 1
fi

git -C "$work" checkout --detach --force "$commit"

echo "building lorcana-wasm @ ${commit:0:9} (wasm-pack --target web --release)"
# Build from inside the crate directory (wasm-pack's positional handling
# misparses paths combined with -p) and prefer the rustup shims over a
# homebrew rustc, so rust-toolchain.toml and the wasm target apply.
export PATH="$HOME/.cargo/bin:$PATH"
(cd "$work/crates/lorcana-wasm" && wasm-pack build --target web --release --out-dir "$out")

catalog="$root/public/catalog"
formats="$root/public/formats"
mkdir -p "$catalog" "$formats"

echo "exporting card catalog + format snapshots @ ${commit:0:9}"
(cd "$work" && cargo run --quiet --release -p lorcana-cli -- export-catalog "$catalog/set1.json")
cp "$work/fixtures/formats/"*.ron "$formats/"

# Record the exported bytes so CI can fail loudly on drift (task 8.2):
# the committed files must be exactly what this pin produces.
# after the wasm + catalog steps: the trained seat (7.x follow-up) fetches
# this model lazily; the sha256 sidecar feeds the contract gate.
MODEL_SRC="$work/crates/lorcana-nn/assets/trained/model.bpk"
if [ -f "$MODEL_SRC" ]; then
    mkdir -p "$root/public/models"
    cp "$MODEL_SRC" "$root/public/models/trained.bpk"
    node -e "
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
writeFileSync('$root/public/models/trained.bpk.sha256',
  createHash('sha256').update(readFileSync('$root/public/models/trained.bpk')).digest('hex') + '\n');
"
fi

node -e "
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync, readdirSync } = require('node:fs');
const digest = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
writeFileSync('$catalog/set1.json.sha256', digest('$catalog/set1.json') + '\n');
for (const file of readdirSync('$formats')) {
  if (file.endsWith('.ron')) {
    writeFileSync('$formats/' + file + '.sha256', digest('$formats/' + file) + '\n');
  }
}
// Provenance for the contract gate (8.2): the artifacts must come from
// the commit the pin records.
writeFileSync('$catalog/provenance.json', JSON.stringify({ repo: '$repo', commit: '$commit' }, null, 2) + '\n');
console.log('catalog + snapshots exported (sha256 sidecars + provenance written)');
"

node -e "
const fs = require('node:fs');
const files = fs.readdirSync('$out');
for (const f of ['lorcana_wasm.js', 'lorcana_wasm_bg.wasm']) {
  if (!files.includes(f)) {
    console.error('error: pkg output missing ' + f + ' (got: ' + files.join(', ') + ')');
    process.exit(1);
  }
}
console.log('engine pkg synced to src/engine/pkg/ (' + files.length + ' files)');
"
