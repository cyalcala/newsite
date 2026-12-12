/-!
# RIVER-MATH-05 — River Tools type system and sequential composition

Abstract model of `isSubtype`, `join` and the `seq` / `each` cases of `typecheck` in
`src/freebies/tools/engine/core.mjs` and `src/freebies/tools/engine/compose.mjs`.

Abstraction gap (stated, not hidden): the JavaScript implementation also checks depth,
node-count and parameter limits, `all`, `branch`, `repeat` and `verify`; those are covered
by the property tests in `tests/unit/tools/compose.test.mjs`. Here a tool is reduced to
its input and output type. Only core Lean is used (no Mathlib) so the file can be checked
with a plain Lean 4 toolchain.
-/

namespace RiverMath.Compose

/-- Base value types. `none` is the "no input" type of generators. -/
inductive Base
  | none | text | file | image | pdf | audio
  deriving DecidableEq, Repr

/-- A River type: a base type or a (one-level) list of a non-`none` base type. -/
inductive Ty
  | base : Base → Ty
  | list : Base → Ty
  deriving DecidableEq, Repr

/-- Base subtyping: reflexive, and image/pdf/audio are files. -/
def baseSub : Base → Base → Bool
  | a, b => a == b || (b == .file && (a == .image || a == .pdf || a == .audio))

/-- Subtyping on types: lists are covariant; a value is never a list and vice versa. -/
def sub : Ty → Ty → Bool
  | .base a, .base b => baseSub a b
  | .list a, .list b => baseSub a b
  | _, _ => false

theorem baseSub_refl (a : Base) : baseSub a a = true := by
  cases a <;> rfl

theorem baseSub_trans (a b c : Base) (h₁ : baseSub a b = true) (h₂ : baseSub b c = true) :
    baseSub a c = true := by
  cases a <;> cases b <;> cases c <;> simp_all [baseSub]

theorem sub_refl (t : Ty) : sub t t = true := by
  cases t <;> simp [sub, baseSub_refl]

theorem sub_trans (a b c : Ty) (h₁ : sub a b = true) (h₂ : sub b c = true) : sub a c = true := by
  cases a <;> cases b <;> cases c <;> simp_all [sub] <;> exact baseSub_trans _ _ _ h₁ h₂

theorem baseSub_antisymm (a b : Base) (h₁ : baseSub a b = true) (h₂ : baseSub b a = true) : a = b := by
  cases a <;> cases b <;> simp_all [baseSub]

theorem sub_antisymm (a b : Ty) (h₁ : sub a b = true) (h₂ : sub b a = true) : a = b := by
  cases a <;> cases b <;> simp_all [sub] <;> exact baseSub_antisymm _ _ h₁ h₂

/-- A tool contract, reduced to its signature. -/
structure Tool where
  input : Ty
  output : Ty

/-- Pipelines: single tools, sequences and `each` (map over a list). -/
inductive Pipe
  | tool : Tool → Pipe
  | seq : List Pipe → Pipe
  | each : Pipe → Pipe

/-- Type of one step applied to an input type, mirroring `typecheck`. -/
def stepTy (t : Tool) (inTy : Ty) : Option Ty :=
  if t.input = .base .none then (if inTy = .base .none then some t.output else none)
  else if sub inTy t.input then some t.output else none

mutual
/-- `check p t` is the inferred output type of `p` on input type `t`, if well typed. -/
def check : Pipe → Ty → Option Ty
  | .tool t, inTy => stepTy t inTy
  | .seq ps, inTy => checkSeq ps inTy
  | .each p, .list b =>
      match check p (.base b) with
      | some (.base o) => some (.list o)
      | _ => none
  | .each _, .base _ => none
def checkSeq : List Pipe → Ty → Option Ty
  | [], t => some t
  | p :: ps, t =>
      match check p t with
      | some u => checkSeq ps u
      | none => none
end

/-- Sequencing is left-to-right fold: appending sequences composes their checks. -/
theorem checkSeq_append (xs ys : List Pipe) (t : Ty) :
    checkSeq (xs ++ ys) t = (checkSeq xs t).bind (checkSeq ys) := by
  induction xs generalizing t with
  | nil => simp [checkSeq, Option.bind]
  | cons p ps ih =>
      simp only [List.cons_append, checkSeq]
      cases check p t with
      | none => rfl
      | some u => exact ih u

/-- Associativity of sequential composition at the type level: `(a ; b) ; c` and
`a ; (b ; c)` infer the same type (or both fail). -/
theorem seq_assoc (a b c : Pipe) (t : Ty) :
    check (.seq [.seq [a, b], c]) t = check (.seq [a, .seq [b, c]]) t := by
  simp only [check, checkSeq]
  cases ha : check a t with
  | none => simp
  | some u =>
      simp only
      cases hb : check b u with
      | none => simp
      | some v =>
          simp only
          cases check c v <;> rfl

/-- A well-typed `each` always produces a list type (never a nested list). -/
theorem each_produces_list (p : Pipe) (t o : Ty) (h : check (.each p) t = some o) :
    ∃ b, o = .list b := by
  cases t with
  | base _ => simp [check] at h
  | list b =>
      simp only [check] at h
      split at h <;> simp_all
      exact ⟨_, h.symm⟩

end RiverMath.Compose
