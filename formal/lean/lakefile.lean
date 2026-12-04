import Lake
open Lake DSL

/-- Lean proofs for AI Freebies River (RIVER-MATH register).

Same toolchain pattern as VA Freelance Hub and techwriter-bot: depend on the
Aeneas Lean backend by path, which pins Mathlib v4.36.0, instead of fetching
Mathlib again. The proofs only use Mathlib. Toolchain setup and the exact
check command are in docs/freebies/MATH_HANDOFF.md.
-/
package «river-math-lean» where

require aeneas from "/workspace/vfh-toolchain/aeneas/backends/lean"

@[default_target]
lean_lib «RiverMath»
