#!/usr/bin/env bash
# Model-check the River TLA+ specs with TLC. The NoTrigger model is EXPECTED to
# violate NoResurrection (it documents the race the catalog trigger closes).
set -uo pipefail
cd "$(dirname "$0")/tla"
[ -f /workspace/vfh-toolchain/env.sh ] && source /workspace/vfh-toolchain/env.sh
fail=0
run() { tlc -deadlock -workers 2 -metadir "$(mktemp -d)" -config "$1" MC_RiverPublish.tla 2>&1; }
for cfg in MC_RiverPublish.cfg MC_RiverPublish_Live.cfg; do
  out=$(run "$cfg")
  if grep -q "No error has been found" <<<"$out"; then echo "OK $cfg :: $(grep -o '[0-9,]* distinct states found' <<<"$out" | tail -1)"; else echo "FAIL $cfg"; echo "$out" | tail -30; fail=1; fi
done
out=$(run MC_RiverPublish_NoTrigger.cfg)
if grep -q "Invariant NoResurrection is violated" <<<"$out"; then echo "OK MC_RiverPublish_NoTrigger.cfg :: counterexample reproduced (expected)"; else echo "FAIL NoTrigger model no longer shows the race"; fail=1; fi
exit $fail
