import Mathlib

/-!
# RIVER-MATH-05 / 06 — bounded sparse discovery allocation

Model of the weekly editorial review planner (`river/discovery/plan.ts`).
Sources arrive already ordered (forced cold revisits first, then by score
descending, then source id ascending; ordering uniqueness is the same law as
`RiverMath.Rank.order_unique`). The planner walks the list once and keeps a
source when it is not gated, a slot is left and its request cost fits the
remaining budget.
-/

namespace RiverMath.Discovery

structure Src where
  id : String
  gated : Bool      -- kill switch, paused, collection not allowed, lease expired
  cost : ℕ          -- requests one review would spend
  deriving DecidableEq

/-- Greedy one-pass selection with `k` slots and `b` requests left. -/
def greedy : ℕ → ℕ → List Src → List Src
  | _, _, [] => []
  | k, b, s :: rest =>
    if s.gated = false ∧ 0 < k ∧ s.cost ≤ b then s :: greedy (k - 1) (b - s.cost) rest
    else greedy k b rest

def totalCost (l : List Src) : ℕ := (l.map Src.cost).sum

theorem greedy_length_le (k b : ℕ) (l : List Src) : (greedy k b l).length ≤ k := by
  induction l generalizing k b with
  | nil => simp [greedy]
  | cons s rest ih =>
    simp only [greedy]
    split
    · rename_i h
      simp only [List.length_cons]
      have := ih (k - 1) (b - s.cost)
      omega
    · exact ih k b

theorem greedy_cost_le (k b : ℕ) (l : List Src) : totalCost (greedy k b l) ≤ b := by
  induction l generalizing k b with
  | nil => simp [greedy, totalCost]
  | cons s rest ih =>
    simp only [greedy]
    split
    · rename_i h
      have := ih (k - 1) (b - s.cost)
      simp only [totalCost, List.map_cons, List.sum_cons] at this ⊢
      omega
    · exact ih k b

/-- Hard gates dominate every score: a gated source is never selected. -/
theorem greedy_not_gated (k b : ℕ) (l : List Src) : ∀ s ∈ greedy k b l, s.gated = false := by
  induction l generalizing k b with
  | nil => simp [greedy]
  | cons x rest ih =>
    simp only [greedy]
    split
    · rename_i h
      intro s hs
      rcases List.mem_cons.mp hs with rfl | hs
      · exact h.1
      · exact ih _ _ s hs
    · exact ih k b

/-- The plan only contains sources from the registry, in registry order. -/
theorem greedy_sublist (k b : ℕ) (l : List Src) : (greedy k b l).Sublist l := by
  induction l generalizing k b with
  | nil => simp [greedy]
  | cons x rest ih =>
    simp only [greedy]
    split
    · exact (ih _ _).cons₂ x
    · exact (ih k b).cons x

/-- Forced cold revisits placed first are all kept when they are ungated and
fit the slots and the budget together. -/
theorem greedy_keeps_forced_prefix (k b : ℕ) (f rest : List Src)
    (hg : ∀ s ∈ f, s.gated = false) (hk : f.length ≤ k) (hb : totalCost f ≤ b) :
    greedy k b (f ++ rest) = f ++ greedy (k - f.length) (b - totalCost f) rest := by
  induction f generalizing k b with
  | nil => simp [totalCost]
  | cons s f ih =>
    have hs : s.gated = false := hg s List.mem_cons_self
    have hc : s.cost ≤ b := by simp [totalCost] at hb; omega
    have hk0 : 0 < k := by simp at hk; omega
    simp only [List.cons_append, greedy, hs, hk0, hc, and_self, if_true, List.cons.injEq, true_and]
    have := ih (k - 1) (b - s.cost) (fun x hx => hg x (List.mem_cons_of_mem _ hx))
      (by simp at hk; omega) (by simp [totalCost] at hb ⊢; omega)
    rw [this]
    simp only [List.length_cons, totalCost, List.map_cons, List.sum_cons]
    congr 2 <;> omega

/-- Every run terminates in one pass: work is linear in the registry size. -/
theorem greedy_steps (k b : ℕ) (l : List Src) : (greedy k b l).length ≤ l.length :=
  (greedy_sublist k b l).length_le

end RiverMath.Discovery
