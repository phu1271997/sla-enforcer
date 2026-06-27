# Architecture

## Components

- **`contracts/sla_enforcer.py`** — the Intelligent Contract. Holds escrow +
  SLA state, runs the non-deterministic settlement audit, and applies the
  deterministic fund release.
- **`frontend/`** — a genlayer-js dApp that signs transactions and reads state.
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
    Note over C,J: validators reach consensus on the MEANING of the verdict
    alt MET
        C->>C: status=MET; send full escrow to provider
    else BREACHED
        C->>C: status=BREACHED; penalty share to customer, rest to provider
    else UNCLEAR
        C->>C: status=UNCLEAR; refund customer in full
    end
```

## Consensus design (content, not shape)

`validator_fn` rejects any leader result that is not a valid `gl.vm.Return` or
whose verdict is not one of MET / BREACHED / UNCLEAR. The aim is agreement on
the **decision**, not merely that the JSON has the right keys.

## Non-determinism boundary

All web/LLM access lives inside `leader_fn` / `validator_fn` passed to
`gl.vm.run_nondet_unsafe`. The deterministic section only parses the agreed
verdict and moves funds. Storage is never touched inside the nondet block.

## Money flow & safety

- Escrow is recorded on creation; `escrow` is zeroed and `settled` set BEFORE
  any `send_value` (reentrancy-safe).
- Penalty math: `to_customer = total * penalty_bps // 10000`, remainder to
  provider — integer arithmetic, no float.
- UNCLEAR never penalizes; it returns funds to the customer.

## Edge cases handled

- Dead / unreachable evidence URL → UNCLEAR, customer refunded.
- Unparseable LLM output → UNCLEAR.
- Settle before `settle_after` → rejected.
- Double settlement → blocked by `settled` flag.
- Zero escrow / penalty bps out of range / non-http URL / empty SLA → rejected
  at creation.
