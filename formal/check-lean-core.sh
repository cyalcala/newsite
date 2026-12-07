#!/usr/bin/env bash
# Check the core-only River Lean models (no Mathlib import) with a plain Lean 4 toolchain.
# Fails on any error, `sorry`/`admit`/`axiom`, or an axiom outside {propext, Quot.sound,
# Classical.choice}. Usage: LEAN=/path/to/lean formal/check-lean-core.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
lean="${LEAN:-$(command -v lean || true)}"
files=("$here/lean/RiverMath/Compose.lean" "$here/lean/RiverMath/Compass.lean")
if grep -nE '\bsorry\b|\badmit\b|^axiom |^import ' "${files[@]}"; then echo "FAIL: sorry/admit/axiom/import in core-only sources"; exit 1; fi
if [[ -z "$lean" || ! -x "$lean" ]]; then echo "BLOCKED: set LEAN to a Lean 4 v4.36.0 binary" >&2; exit 2; fi
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
n=0
for f in "${files[@]}"; do
  ns=$(grep -oE '^namespace [A-Za-z.]+' "$f" | head -1 | awk '{print $2}')
  thms=$(grep -oE '^theorem [A-Za-z0-9_.'"'"']+' "$f" | awk '{print $2}')
  { cat "$f"; echo; for t in $thms; do echo "#print axioms ${ns}.${t}"; done; } > "$tmp/check.lean"
  out=$("$lean" "$tmp/check.lean" 2>&1) || { printf 'FAIL %s\n%s\n' "$f" "$out" >&2; exit 1; }
  for t in $thms; do
    line=$(grep -F "'${ns}.${t}'" <<<"$out" || true)
    [[ -n "$line" ]] || { echo "FAIL: no axiom report for ${ns}.${t}" >&2; exit 1; }
    if grep -q 'depends on axioms' <<<"$line" && grep -vqE 'axioms: \[((propext|Quot\.sound|Classical\.choice)(, )?)+\]' <<<"$line"; then echo "FAIL: non-standard axiom: $line" >&2; exit 1; fi
    n=$((n + 1))
  done
done
echo "PASS: $n core-only River theorems checked with $("$lean" --version | head -1)"
