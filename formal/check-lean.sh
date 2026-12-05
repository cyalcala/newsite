#!/usr/bin/env bash
# Check the River Lean proofs. Needs a Lean 4 v4.36.0 project with Mathlib already built
# (default: the shared box toolchain project). Fails on any error, `sorry`, or a
# non-standard axiom. Usage: formal/check-lean.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
proj="${RIVER_MATHLIB_PROJECT:-/workspace/vfh-math-work/proofs/vfh-math-lean}"
[ -f /workspace/vfh-toolchain/env.sh ] && source /workspace/vfh-toolchain/env.sh
if grep -rnE '\bsorry\b|\badmit\b|^axiom ' "$here/lean/RiverMath"; then echo "FAIL: sorry/admit/axiom in sources"; exit 1; fi
if [[ ! -d "$proj" ]] || ! command -v lake >/dev/null; then
  echo "BLOCKED: set RIVER_MATHLIB_PROJECT to a configured Mathlib project and install lake" >&2
  exit 2
fi
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
fail=0; n=0
for f in "$here"/lean/RiverMath/*.lean; do
  mod="RiverMath.$(basename "$f" .lean)"
  thms=$(grep -oE '^theorem [A-Za-z0-9_.'"'"']+' "$f" | awk '{print $2}')
  { cat "$f"; echo; for t in $thms; do echo "#print axioms ${mod}.${t}"; done; } > "$tmp/check.lean"
  if ! out=$(cd "$proj" && lake env lean "$tmp/check.lean" 2>&1); then
    printf 'FAIL %s\n%s\n' "$f" "$out" >&2
    fail=1
    continue
  fi
  module_failed=0
  for t in $thms; do
    if ! grep -F "'${mod}.${t}'" <<<"$out" | grep -E 'depends on axioms:|does not depend on any axioms' >/dev/null; then
      echo "FAIL: missing axiom report for ${mod}.${t}" >&2
      module_failed=1
    fi
  done
  if grep -q 'sorryAx' <<<"$out"; then echo "FAIL sorryAx in $f"; module_failed=1; fi
  bad=$(grep -oE "depends on axioms: \[[^]]*\]" <<<"$out" | tr -d '[],' | tr ' ' '\n' | grep -vE '^(depends|on|axioms:|propext|Classical.choice|Quot.sound|)$' | sort -u || true)
  [ -n "$bad" ] && { echo "FAIL non-standard axioms in $f: $bad"; module_failed=1; }
  if (( module_failed )); then fail=1; continue; fi
  c=$(wc -w <<<"$thms"); n=$((n+c)); echo "OK $mod: $c theorems"
done
echo "TOTAL theorems: $n"; exit $fail
