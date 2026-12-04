---------------------------- MODULE RiverPublish ----------------------------
(***************************************************************************)
(* RIVER-MATH-09 / RIVER-MATH-10: publication integrity under independent  *)
(* runners.                                                                *)
(*                                                                         *)
(* Models river/publish/gateway.ts against one shared catalog (D1). Each   *)
(* gateway runs in its own environment with its own lake, so the lake     *)
(* lease in lake_leases gives NO mutual exclusion between them (an         *)
(* ephemeral GitHub runner's SQLite file is private to that runner). The   *)
(* model therefore has no lease at all: safety must come from the catalog  *)
(* itself.                                                                 *)
(*                                                                         *)
(* A gateway loads catalog_suppressions (gateway.ts:347-359), checks its   *)
(* intent against that snapshot, then later applies one atomic batch       *)
(* (gateway.ts:470-635). A gateway can crash between steps and retry an    *)
(* intent whose outcome is uncertain (reconciliation, gateway.ts:119-202). *)
(*                                                                         *)
(* SuppressTrigger = TRUE models migration 0002: a catalog trigger that    *)
(* aborts any write making a suppressed resource active, evaluated inside  *)
(* the batch.                                                              *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets, TLC

CONSTANTS Gateways, Intents, Action, Version, Owner, SuppressTrigger

ASSUME \A i \in Intents : Action[i] \in {"publish", "withdraw"} /\ Version[i] \in Nat
ASSUME \A i \in Intents : Owner[i] \in Gateways

VARIABLES
  status,     \* catalog_resources.status of the one modelled resource
  cv,         \* catalog_resources.content_version
  supp,       \* row present in catalog_suppressions
  receipts,   \* catalog_receipts (append-only set of applied intent keys)
  changes,    \* number of catalog_changes rows written
  pc,         \* per intent: "staged" | "loaded" | "sent" | "confirmed" | "blocked"
  seen        \* per intent: suppression snapshot read at load time

vars == <<status, cv, supp, receipts, changes, pc, seen>>

Init ==
  /\ status = "none" /\ cv = 0 /\ supp = FALSE
  /\ receipts = {} /\ changes = 0
  /\ pc = [i \in Intents |-> "staged"]
  /\ seen = [i \in Intents |-> FALSE]

\* Gateway reads suppressions and its staged intent.
Load(i) ==
  /\ pc[i] \in {"staged", "sent"}           \* "sent" = uncertain, retried
  /\ pc' = [pc EXCEPT ![i] = "loaded"]
  /\ seen' = [seen EXCEPT ![i] = supp]
  /\ UNCHANGED <<status, cv, supp, receipts, changes>>

\* Pre-batch gate: the snapshot says suppressed -> intent blocked.
Block(i) ==
  /\ pc[i] = "loaded" /\ Action[i] = "publish" /\ seen[i]
  /\ pc' = [pc EXCEPT ![i] = "blocked"]
  /\ UNCHANGED <<status, cv, supp, receipts, changes, seen>>

PublishWins(i) ==
  Version[i] > cv \/ (Version[i] = cv /\ status = "active")

\* One atomic D1 batch. A receipt that already exists makes it a no-op
\* (INSERT OR IGNORE + receipt-required triggers).
Apply(i) ==
  /\ pc[i] = "loaded"
  /\ ~(Action[i] = "publish" /\ seen[i])
  /\ IF i \in receipts
       THEN /\ pc' = [pc EXCEPT ![i] = "confirmed"]
            /\ UNCHANGED <<status, cv, supp, receipts, changes>>
     ELSE IF Action[i] = "publish"
       THEN IF SuppressTrigger /\ supp /\ PublishWins(i)
              THEN \* trigger aborts the whole batch; gateway marks the run's
                   \* intents uncertain and reconciliation (no receipt) requeues
                   \* them as staged. The next load sees the suppression.
                   /\ pc' = [pc EXCEPT ![i] = "staged"]
                   /\ UNCHANGED <<status, cv, supp, receipts, changes>>
              ELSE /\ receipts' = receipts \cup {i}
                   /\ changes' = changes + 1
                   /\ IF PublishWins(i)
                        THEN /\ status' = "active" /\ cv' = Version[i]
                        ELSE UNCHANGED <<status, cv>>
                   /\ pc' = [pc EXCEPT ![i] = "sent"]
                   /\ UNCHANGED supp
       ELSE \* withdraw
            /\ receipts' = receipts \cup {i}
            /\ changes' = changes + 1
            /\ status' = IF status = "none" THEN "none" ELSE "withdrawn"
            /\ cv' = IF Version[i] > cv THEN Version[i] ELSE cv
            /\ supp' = TRUE
            /\ pc' = [pc EXCEPT ![i] = "sent"]
  /\ UNCHANGED seen

\* Confirm after the batch (separate lake transaction).
Confirm(i) ==
  /\ pc[i] = "sent" /\ i \in receipts
  /\ pc' = [pc EXCEPT ![i] = "confirmed"]
  /\ UNCHANGED <<status, cv, supp, receipts, changes, seen>>

\* Crash before confirm: the intent stays "sent" (uncertain) and may be
\* retried by any later run; a crash before the batch loses only the load.
Crash(i) ==
  /\ pc[i] = "loaded"
  /\ pc' = [pc EXCEPT ![i] = "staged"]
  /\ UNCHANGED <<status, cv, supp, receipts, changes, seen>>

Next == \E i \in Intents : Load(i) \/ Block(i) \/ Apply(i) \/ Confirm(i) \/ Crash(i)

Spec == Init /\ [][Next]_vars

\* Liveness check without crashes: every intent ends confirmed or blocked
\* (the abort above cannot livelock publication).
NextNoCrash == \E i \in Intents : Load(i) \/ Block(i) \/ Apply(i) \/ Confirm(i)
LiveSpec == Init /\ [][NextNoCrash]_vars /\ WF_vars(NextNoCrash)
Settled == <>[](\A i \in Intents : pc[i] \in {"confirmed", "blocked"})

----------------------------------------------------------------------------
TypeOK ==
  /\ status \in {"none", "active", "withdrawn"}
  /\ supp \in BOOLEAN
  /\ receipts \subseteq Intents
  /\ pc \in [Intents -> {"staged", "loaded", "sent", "confirmed", "blocked"}]

\* A withdrawn (suppressed) resource is never active again.
NoResurrection == supp => status # "active"

\* Every applied intent wrote exactly one change row: retries are idempotent.
Idempotent == changes = Cardinality(receipts)

\* Content version never goes backwards.
VersionMonotone == [][cv' >= cv]_vars

\* Confirmed intents really were applied.
ConfirmedApplied == \A i \in Intents : pc[i] = "confirmed" => i \in receipts
=============================================================================
