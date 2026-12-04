#!/usr/bin/env bash
# Check the River Lean proofs. Needs a Lean 4 v4.36.0 project with Mathlib already built
# (default: the shared box toolchain project). Fails on any error, `sorry`, or a
# non-standard axiom. Usage: formal/check-lean.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
proj="${RIVER_MATHLIB_PROJECT:-/workspace/vfh-math-work/proofs/vfh-math-lean}"
[ -f /workspace/vfh-toolchain/env.sh ] && source /workspace/vfh-toolchain/env.sh
if grep -rnE '\bsorry\b|\badmit\b|^axiom ' "$here/lean/RiverMath"; then echo "FAIL: sorry/admit/axiom in sources"; exit 1; fi
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
fail=0; n=0
for f in "$here"/lean/RiverMath/*.lean; do
  mod="RiverMath.$(basename "$f" .lean)"
  thms=$(grep -oE '^theorem [A-Za-z0-9_.'"'"']+' "$f" | awk '{print $2}')
  { cat "$f"; echo; echo "open ${mod#RiverMath.} in"; for t in $thms; do echo "#print axioms ${mod}.${t}"; done; } > "$tmp/check.lean"
  sed -i "s/^open ${mod#RiverMath.} in$//" "$tmp/check.lean"
  out=$(cd "$proj" && lake env lean "$tmp/check.lean" 2>&1 | grep -v 'repository has local changes' | grep -v 'packages/mathlib$' || true)
  if grep -q 'error' <<<"$out"; then echo "FAIL $f"; echo "$out" | head -40; fail=1; continue; fi
  if grep -q 'sorryAx' <<<"$out"; then echo "FAIL sorryAx in $f"; fail=1; fi
  bad=$(grep -oE "depends on axioms: \[[^]]*\]" <<<"$out" | tr -d '[],' | tr ' ' '\n' | grep -vE '^(depends|on|axioms:|propext|Classical.choice|Quot.sound|)$' | sort -u || true)
  [ -n "$bad" ] && { echo "FAIL non-standard axioms in $f: $bad"; fail=1; }
  c=$(wc -w <<<"$thms"); n=$((n+c)); echo "OK $mod: $c theorems"
done
echo "TOTAL theorems: $n"; exit $fail
