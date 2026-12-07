/-!
# RIVER-MATH-06 — River Compass score monotonicity and filter safety

Abstract model of `score` and `rank` in `src/freebies/tools/public/compass-score.mjs`.

Abstraction gap (stated, not hidden): the JavaScript score is a weighted *mean* of factors
in [0, 1] using IEEE doubles, with unknown factors read as 0. Here factors are natural
numbers in hundredths (0..100), weights are natural numbers, and we reason about the
weighted *sum*; dividing by the positive constant total weight preserves order, which is
checked numerically in `tests/unit/tools/passport-compass.test.mjs`. Core Lean only.
-/

namespace RiverMath.Compass

/-- Weighted sum of factors; `none` (unknown evidence) contributes 0. -/
def wsum : List (Nat × Option Nat) → Nat
  | [] => 0
  | (w, f) :: rest => w * f.getD 0 + wsum rest

/-- Pointwise order on factor lists with identical weights: each known factor may only grow,
and an unknown factor may become known. -/
def le : List (Nat × Option Nat) → List (Nat × Option Nat) → Prop
  | [], [] => True
  | (w, f) :: xs, (w', g) :: ys => w = w' ∧ f.getD 0 ≤ g.getD 0 ∧ le xs ys
  | _, _ => False

/-- Monotonicity: improving evidence never lowers the score. -/
theorem wsum_mono : ∀ (xs ys : List (Nat × Option Nat)), le xs ys → wsum xs ≤ wsum ys
  | [], [], _ => Nat.le_refl 0
  | (w, f) :: xs, (w', g) :: ys, h => by
      obtain ⟨hw, hf, hr⟩ := h
      subst hw
      simp only [wsum]
      exact Nat.add_le_add (Nat.mul_le_mul_left w hf) (wsum_mono xs ys hr)
  | [], _ :: _, h => absurd h (by simp [le])
  | _ :: _, [], h => absurd h (by simp [le])

/-- Unknown evidence never helps: replacing `none` by `some 0` leaves the score unchanged. -/
theorem unknown_is_zero (w : Nat) (rest : List (Nat × Option Nat)) :
    wsum ((w, none) :: rest) = wsum ((w, some 0) :: rest) := by
  simp [wsum]

/-- Scaling every weight by `c` scales the sum by `c` (so the mean is scale-invariant). -/
def scale (c : Nat) : List (Nat × Option Nat) → List (Nat × Option Nat)
  | [] => []
  | (w, f) :: rest => (c * w, f) :: scale c rest

theorem wsum_scale (c : Nat) : ∀ xs, wsum (scale c xs) = c * wsum xs
  | [] => by simp [wsum, scale]
  | (w, f) :: rest => by
      simp only [scale, wsum, wsum_scale c rest, Nat.mul_add, Nat.mul_assoc]

/-- Filters are `List.filter`: the result is a sublist, so filtering only removes items and
keeps the relative order of what remains. -/
theorem filter_sublist {α : Type} (p : α → Bool) (xs : List α) : (xs.filter p).Sublist xs :=
  List.filter_sublist

end RiverMath.Compass
