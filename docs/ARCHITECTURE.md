# Architecture

## Components

- **`contracts/sla_enforcer.py`** — the Intelligent Contract. Holds escrow
  and SLA state, runs the non-deterministic settlement audit, and applies the
  deterministic fund release.
- **`frontend/`** — a genlayer-js dApp that signs transactions via MetaMask
  and reads state via the public studionet RPC.
- **`scripts/`** — deploy + seed utilities.

## Settlement sequence

```mermaid
sequenceDiagram
    participant K as Caller / keeper
    participant C as Contract
    participant W as Web (status page)
    participant J as AI Jury (validators)

    K->>C: settle(id)  (after settle_after)
    C->>W: gl.nondet.web.render(evidence_url)
    W-->>C: page text
    C->>J: gl.nondet.exec_prompt(sla_text + evidence)
    J-->>C: verdict {MET|BREACHED|UNCLEAR, reason}
    Note over C,J: Every validator re-runs the audit;<br/>consensus reached on the meaning of the verdict
    alt MET
        C->>C: status=MET; send full escrow to provider
    else BREACHED
        C->>C: status=BREACHED; penalty share to customer, rest to provider
    else UNCLEAR
        C->>C: status=UNCLEAR; refund customer in full
    end
```

## Consensus design (meaning, not shape)

`validator_fn` receives the leader's `Return`, extracts the leader's verdict
from the payload, then **re-runs the same audit itself** — fetching the
evidence URL and asking its own LLM to render a verdict — and agrees only if
its own verdict matches the leader's. This means:

- Two validators that phrase `reason` differently still agree.
- Two validators that produce different verdicts do **not** both pass, even
  when both payloads are schema-valid JSON.

That is the design bar Trục 2 targets: consensus over the *decision*, not
merely over the JSON keys. `strict_eq` would have failed here because the
`reason` field is free-text.

The audit is written once and re-used by both leader and validator via a
nested closure, so there is no risk of the two sides drifting apart in prompt
or URL.

## Non-determinism boundary

All web/LLM access is confined to functions passed into `gl.vm.run_nondet`.
Storage is read *before* the nondet block and written *after* it. The nondet
block never touches contract storage.

`gl.vm.run_nondet` is the sandboxed API on py-genlayer 0.2.x — validator
exceptions are handled as disagreement rather than crashing the tx. The code
falls back to `gl.vm.run_nondet_unsafe` via `AttributeError` for older Studio
builds that only expose the unsafe variant.

## Money flow & safety

- Escrow is recorded on creation; `escrow` is zeroed and `settled` set BEFORE
  any `emit_transfer(value=...)` (reentrancy-safe).
- Penalty math: `to_customer = total * penalty_bps // 10000`, remainder to
  provider — integer arithmetic, no float. Customer receives the floor,
  provider receives the remainder, so no wei is created or lost.
- UNCLEAR never penalizes; the customer is refunded in full. An unreachable
  evidence URL or an unparseable LLM output collapses to UNCLEAR — the
  provider does not get a free win on evidence failure.

## Edge cases handled

- Dead / unreachable evidence URL → UNCLEAR, customer refunded.
- Unparseable LLM output → UNCLEAR.
- Verdict outside {MET, BREACHED, UNCLEAR} → UNCLEAR.
- Settle before `settle_after` → rejected with a clear error.
- Double settlement → blocked by the `settled` flag.
- Zero escrow / penalty bps out of range / non-http URL / empty SLA /
  over-long SLA / duplicate agreement id → rejected at creation.
