import Mathlib

/-!
# RIVER-MATH-04 — ranking correctness

Abstract model of `explainRank` in `river/refine/rank.ts` and of the
score-then-slug ordering used by the static build (`src/freebies/m2.cjs`,
`src/freebies/assets.cjs`).

Abstraction gap (stated, not hidden): the TypeScript code works in IEEE
doubles and rounds each component to hundredths; this model uses exact
rationals with no rounding. The property tests in
`tests/unit/river/rank-properties.test.mts` check the same laws on the real
implementation, including rounding.
-/

namespace RiverMath.Rank

/-- Verification levels in editorial order. -/
inductive Level
  | discovered
  | sourceVerified
  | editoriallyCurated
  | handsOnTested
  deriving DecidableEq

def Level.ord : Level → Nat
  | .discovered => 0
  | .sourceVerified => 1
  | .editoriallyCurated => 2
  | .handsOnTested => 3

/-- How the access class is treated by the config. -/
inductive AccessMod
  | permanent
  | trial
  | neutral

structure Band where
  maxAge : ℚ
  pts : ℚ

structure Config where
  rw : ℚ
  vb : Level → ℚ
  bands : List Band
  perm : ℚ
  trial : ℚ
  momMax : ℚ

/-- Recency bands as `validateRankingConfig` now requires: strictly increasing
age limits and non-increasing points, all points non-negative. -/
def BandsValid (bs : List Band) : Prop :=
  bs.Pairwise (fun a b => a.maxAge < b.maxAge ∧ b.pts ≤ a.pts) ∧ ∀ b ∈ bs, 0 ≤ b.pts

def Valid (c : Config) : Prop :=
  0 ≤ c.rw ∧ c.rw ≤ 1 ∧
  (∀ l, 0 ≤ c.vb l ∧ c.vb l ≤ 30) ∧
  (∀ l₁ l₂, l₁.ord ≤ l₂.ord → c.vb l₁ ≤ c.vb l₂) ∧
  BandsValid c.bands ∧
  0 ≤ c.perm ∧ c.perm ≤ 30 ∧ -50 ≤ c.trial ∧ c.trial ≤ 0 ∧
  0 ≤ c.momMax ∧ c.momMax ≤ 30

/-- First band whose limit covers the age. `none` age = no usable timestamp
(missing, unparseable, or future-dated beyond clock skew): no points. -/
def recency : List Band → Option ℚ → ℚ
  | _, none => 0
  | [], some _ => 0
  | b :: bs, some a => if a ≤ b.maxAge then b.pts else recency bs (some a)

def accessPts (c : Config) : AccessMod → ℚ
  | .permanent => c.perm
  | .trial => c.trial
  | .neutral => 0

def clampQ (lo hi x : ℚ) : ℚ := max lo (min hi x)

/-- Momentum bonus from a momentum score `m` (already clamped to 0..100 in TS);
`none` = no documented momentum window. -/
def momPts (c : Config) : Option ℚ → ℚ
  | none => 0
  | some m => min c.momMax (clampQ 0 100 m / 100 * c.momMax)

structure Input where
  rubric : ℚ
  level : Level
  age : Option ℚ
  access : AccessMod
  momentum : Option ℚ

def raw (c : Config) (i : Input) : ℚ :=
  clampQ 0 100 i.rubric * c.rw + c.vb i.level + recency c.bands i.age +
    accessPts c i.access + momPts c i.momentum

def score (c : Config) (i : Input) : ℚ := clampQ 0 100 (raw c i)

/-! ## Boundedness (holds for every config, valid or not) -/

theorem clampQ_ge {lo hi x : ℚ} : lo ≤ clampQ lo hi x := le_max_left _ _

theorem clampQ_le {lo hi x : ℚ} (h : lo ≤ hi) : clampQ lo hi x ≤ hi :=
  max_le h (min_le_left _ _)

theorem clampQ_mono {lo hi x y : ℚ} (h : x ≤ y) : clampQ lo hi x ≤ clampQ lo hi y :=
  max_le_max le_rfl (min_le_min le_rfl h)

theorem score_bounded (c : Config) (i : Input) : 0 ≤ score c i ∧ score c i ≤ 100 :=
  ⟨clampQ_ge, clampQ_le (by norm_num)⟩

/-! ## Monotonicity under a valid config -/

theorem score_mono_rubric {c : Config} (hc : Valid c) (i : Input) {t₁ t₂ : ℚ}
    (h : t₁ ≤ t₂) : score c { i with rubric := t₁ } ≤ score c { i with rubric := t₂ } := by
  unfold score raw
  apply clampQ_mono
  have : clampQ 0 100 t₁ ≤ clampQ 0 100 t₂ := clampQ_mono h
  have := mul_le_mul_of_nonneg_right this hc.1
  simp only
  linarith

theorem score_mono_level {c : Config} (hc : Valid c) (i : Input) {l₁ l₂ : Level}
    (h : l₁.ord ≤ l₂.ord) : score c { i with level := l₁ } ≤ score c { i with level := l₂ } := by
  unfold score raw
  apply clampQ_mono
  have := hc.2.2.2.1 l₁ l₂ h
  simp only
  linarith

/-- If every band pays at most `B` (and `B ≥ 0`), recency pays at most `B`. -/
theorem recency_le_of_forall {bs : List Band} {B : ℚ} (hle : ∀ x ∈ bs, x.pts ≤ B) (h0 : 0 ≤ B)
    (a : ℚ) : recency bs (some a) ≤ B := by
  induction bs with
  | nil => simpa [recency] using h0
  | cons d ds ih =>
    simp only [recency]
    split
    · exact hle d List.mem_cons_self
    · exact ih (fun x hx => hle x (List.mem_cons_of_mem _ hx))

/-- Fresher evidence never earns fewer recency points. -/
theorem recency_antitone {bs : List Band} (hv : BandsValid bs) {a₁ a₂ : ℚ} (h : a₁ ≤ a₂) :
    recency bs (some a₂) ≤ recency bs (some a₁) := by
  induction bs with
  | nil => simp [recency]
  | cons b bs ih =>
    obtain ⟨hp, hn⟩ := hv
    rw [List.pairwise_cons] at hp
    have hv' : BandsValid bs := ⟨hp.2, fun x hx => hn x (List.mem_cons_of_mem _ hx)⟩
    have tail_le : ∀ a, recency bs (some a) ≤ b.pts :=
      recency_le_of_forall (fun x hx => (hp.1 x hx).2) (hn b List.mem_cons_self)
    simp only [recency]
    by_cases h2 : a₂ ≤ b.maxAge
    · have h1 : a₁ ≤ b.maxAge := le_trans h h2
      simp [h1, h2]
    · by_cases h1 : a₁ ≤ b.maxAge
      · simp only [h1, h2, ite_true, ite_false]
        exact tail_le a₂
      · simp only [h1, h2, ite_false]
        exact ih hv'

/-- A missing, invalid or future-dated timestamp earns nothing. -/
theorem recency_none (bs : List Band) : recency bs none = 0 := by
  cases bs <;> rfl

theorem momPts_bounds {c : Config} (hc : Valid c) (m : Option ℚ) :
    0 ≤ momPts c m ∧ momPts c m ≤ c.momMax := by
  have hm0 : 0 ≤ c.momMax := hc.2.2.2.2.2.2.2.2.2.1
  cases m with
  | none => exact ⟨le_refl 0, hm0⟩
  | some m =>
    refine ⟨le_min hm0 ?_, min_le_left _ _⟩
    have : 0 ≤ clampQ 0 100 m := clampQ_ge
    positivity

/-- Clamping to `[0, 100]` is 1-Lipschitz. -/
theorem clampQ_lip (x y : ℚ) : |clampQ 0 100 x - clampQ 0 100 y| ≤ |x - y| := by
  unfold clampQ
  rcases le_total x y with h | h
  · rw [abs_sub_comm x y, abs_of_nonneg (sub_nonneg.mpr h), abs_le]
    constructor <;> simp only [max_def, min_def] <;> split_ifs <;> linarith
  · rw [abs_of_nonneg (sub_nonneg.mpr h), abs_le]
    constructor <;> simp only [max_def, min_def] <;> split_ifs <;> linarith

/-- Popularity bound: changing only the momentum evidence moves the final score
by at most `momentum.max_points`. -/
theorem momentum_effect_bounded {c : Config} (hc : Valid c) (i : Input) (m₁ m₂ : Option ℚ) :
    |score c { i with momentum := m₁ } - score c { i with momentum := m₂ }| ≤ c.momMax := by
  have b1 := momPts_bounds hc m₁
  have b2 := momPts_bounds hc m₂
  have hraw : |raw c { i with momentum := m₁ } - raw c { i with momentum := m₂ }| ≤ c.momMax := by
    unfold raw; simp only
    rw [abs_le]; constructor <;> linarith [b1.1, b1.2, b2.1, b2.2]
  have lip : ∀ x y : ℚ, |clampQ 0 100 x - clampQ 0 100 y| ≤ |x - y| := clampQ_lip
  exact le_trans (lip _ _) hraw

/-- Popularity cannot overturn a quality gap: if two resources agree on every
other signal and the rubric gap is worth more than the whole momentum budget,
the higher-rubric resource ranks at least as high whatever the momenta. -/
theorem popularity_cannot_overturn_quality {c : Config} (hc : Valid c) (i : Input)
    {t₁ t₂ : ℚ} (m₁ m₂ : Option ℚ)
    (gap : clampQ 0 100 t₁ * c.rw + c.momMax ≤ clampQ 0 100 t₂ * c.rw) :
    score c { i with rubric := t₁, momentum := m₁ } ≤ score c { i with rubric := t₂, momentum := m₂ } := by
  unfold score
  apply clampQ_mono
  unfold raw; simp only
  have b1 := momPts_bounds hc m₁
  have b2 := momPts_bounds hc m₂
  linarith [b1.2, b2.1]

/-! ## Deterministic ordering

Items are ordered by score descending, then slug ascending by code point.
Lean's `String` order is lexicographic on characters (code points), which is
what the build's `a < b` slug comparison computes for the ASCII slugs the
validator allows. -/

def before (a b : ℚ × String) : Prop := b.1 < a.1 ∨ (a.1 = b.1 ∧ a.2 ≤ b.2)

instance : Std.Antisymm before where
  antisymm a b hab hba := by
    rcases a with ⟨sa, na⟩; rcases b with ⟨sb, nb⟩
    simp only [before] at hab hba
    rcases hab with h | ⟨h1, h2⟩ <;> rcases hba with h' | ⟨h1', h2'⟩
    · exact absurd (lt_trans h h') (lt_irrefl _)
    · exact absurd h (by rw [h1']; exact lt_irrefl _)
    · exact absurd h' (by rw [h1]; exact lt_irrefl _)
    · simp only [Prod.mk.injEq]; exact ⟨h1, le_antisymm h2 h2'⟩

/-- Any two orderings of the same items that both respect score-then-slug are
identical: the published order does not depend on input order, engine or
locale. -/
theorem order_unique {l₁ l₂ : List (ℚ × String)} (hp : l₁.Perm l₂)
    (h₁ : l₁.Pairwise before) (h₂ : l₂.Pairwise before) : l₁ = l₂ :=
  List.Perm.eq_of_pairwise' h₁ h₂ hp

end RiverMath.Rank
