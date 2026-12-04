------------------------- MODULE MC_RiverPublish -------------------------
(* Model values for TLC: one resource, an early publish p1 and a withdraw w1 *)
(* from runner g1, and a later-versioned publish p2 from an independent     *)
(* runner g2 whose lake never saw the withdrawal.                           *)
EXTENDS RiverPublish
CONSTANTS p1, w1, p2, g1, g2
MCIntents == {p1, w1, p2}
MCGateways == {g1, g2}
MCAction == (p1 :> "publish") @@ (w1 :> "withdraw") @@ (p2 :> "publish")
MCVersion == (p1 :> 1) @@ (w1 :> 2) @@ (p2 :> 3)
MCOwner == (p1 :> g1) @@ (w1 :> g1) @@ (p2 :> g2)
===========================================================================
