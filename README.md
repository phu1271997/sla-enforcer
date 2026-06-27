# ⚙️ SLA Auto-Enforcer

**Self-enforcing service-level agreements on GenLayer.**

A customer and a SaaS / hosting provider lock funds into escrow alongside a
Service Level Agreement written in **plain natural language** — *"uptime ≥
99.9% this month, excluding announced maintenance"*, *"all P1 tickets answered
within 4 hours"*. At settlement, the Intelligent Contract reads the provider's
**public evidence** on-chain (status page, public uptime API, incident history)
via `gl.nondet.web.render`, and a decentralized **AI jury**
(`gl.nondet.exec_prompt`) judges whether the SLA was met. The escrow then
releases automatically: to the provider if **met**, or split with a penalty to
the customer if **breached**. No lawyers, no manual reconciliation.

> **Why this dies without GenLayer:** reading a provider's status page and
> interpreting whether a natural-language SLA — *with its carve-outs* — was
> actually met is impossible on a traditional smart-contract chain. There is no
> oracle for "was the SLA honoured this month"; the subjective judgement over
> live web evidence *is* the enforcement mechanism.

---

## How it works

```
Customer ──create_agreement(escrow, sla_text, evidence_url)──▶ Escrow locked
                                                                    │
Anyone (after settle_after) ──settle()──────────────────────────────┤
                                                                    ▼
                              gl.nondet.web.render(evidence_url)   ← reads live status page
                                                                    ▼
                              gl.nondet.exec_prompt(sla + evidence) ← AI jury
                                                                    ▼
                              validators reach consensus on the VERDICT
                                                                    ▼
              MET      → full escrow released to provider
              BREACHED → penalty share to customer, remainder to provider
              UNCLEAR  → escrow refunded to customer (no penalty assessed)
```

The verdict consensus checks the **meaning** of the decision (MET / BREACHED /
UNCLEAR), not merely the JSON shape — two validators that look schema-valid but
disagree on the verdict will not both pass.

---

## Repository layout

```
contracts/
  sla_enforcer.py       # the Intelligent Contract (core)
  storage_test.py       # minimal sanity contract — deploy first
frontend/
  src/genlayer.ts       # genlayer-js client — real reads/writes
  src/App.tsx           # full user-journey UI
tests/
  test_sla_enforcer.py  # creation, settlement (met/breached/unclear), gates
  conftest.py           # fixtures mocking the AI jury
scripts/
  deploy.ts             # deploy via genlayer-js / CLI
  seed.ts               # seed sample agreements
docs/
  ARCHITECTURE.md       # flow + consensus design
  SECURITY.md           # threat model
```

---

## Contract API

| Method | Type | Description |
|---|---|---|
| `create_agreement(id, provider, sla_text, evidence_url, penalty_bps, settle_after)` | write payable | Customer funds escrow against an SLA. |
| `settle(id)` | write | Anyone (after `settle_after`) runs the AI jury; releases escrow per verdict. |
| `get_agreement(id)` | view | Full agreement detail as JSON. |
| `list_agreements()` | view | Summary list as JSON. |

Status codes: 0 ACTIVE, 1 MET, 2 BREACHED, 3 UNCLEAR.
`penalty_bps` is basis points (0–10000); on breach, that share goes to the
customer and the remainder to the provider.

---

## Deploying on GenLayer Studio (fastest path)

1. Open <https://studio.genlayer.com/run-debug>.
2. **Settings → Reset Storage → Confirm**, then hard refresh (Cmd/Ctrl+Shift+R).
3. Deploy `contracts/storage_test.py`, call `bump`/`get` to confirm env health.
4. Deploy `contracts/sla_enforcer.py`.
5. Click the deploy tx → confirm **Result: SUCCESS** (not just *FINALIZED*).
6. Copy the address into `frontend/.env` as `VITE_CONTRACT_ADDRESS`.

> The first two contract lines (`# v0.2.16` and the `# { "Depends": … }`
> comment) are required — without them Studio falls back to an old runtime.

### CLI / CI

```bash
export DEPLOYER_PRIVATE_KEY=0x...
npx tsx scripts/deploy.ts
```

---

## Running the frontend

```bash
cd frontend
cp .env.example .env        # then set VITE_CONTRACT_ADDRESS
npm install
npm run dev
```

The frontend uses **genlayer-js** to sign transactions, trigger settlement, and
read verdicts from the deployed contract. Deploy live on Vercel/Netlify.

### Seeding demo data

```bash
DEPLOYER_PRIVATE_KEY=0x... VITE_CONTRACT_ADDRESS=0x... npx tsx scripts/seed.ts
```

---

## Testing

```bash
pip install genlayer-test
gltest tests/
```

Covered: create/list, settlement for MET (full release), BREACHED (penalty
split), UNCLEAR (refund), plus gates — too-early settle, double-settle, unknown
agreement, zero escrow, bad penalty bps, non-http URL, empty SLA.

---

## Status & disclaimers

Built for the GenLayer testnet (Bradbury). GenLayer is in active development;
runtime version pins, SDK APIs, and policies may change — verify against
official docs before relying on anything here. Demonstration project, not
audited for production use.

## License

MIT
