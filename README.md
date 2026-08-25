# SLA Auto-Enforcer

**Self-enforcing service-level agreements on GenLayer.**

Live app: <https://sla-enforcer.vercel.app>
Contract: [`0x69A979C15C87D3f791Cb22D79d29eF3e6aba0ddE`](https://explorer-studio.genlayer.com/address/0x69A979C15C87D3f791Cb22D79d29eF3e6aba0ddE) on GenLayer **studionet**

A customer and a SaaS / hosting provider lock funds into escrow alongside a
Service Level Agreement written in **plain natural language** — *"uptime ≥
99.9% over the last 30 days, excluding announced maintenance"*, *"all P1
tickets answered within 4 hours"*. At settlement, the Intelligent Contract
reads the provider's **public evidence** on-chain (status page, uptime API,
incident history) via `gl.nondet.web.render`, and a decentralized **AI jury**
(`gl.nondet.exec_prompt`) judges whether the SLA was met. The escrow then
releases automatically: to the provider on **MET**, split with a penalty to the
customer on **BREACHED**, refunded to the customer on **UNCLEAR**. No lawyers,
no manual reconciliation.

> **Why this dies without GenLayer.** Reading a provider's status page and
> interpreting whether a natural-language SLA — *with its carve-outs* — was
> actually met is impossible on a traditional smart-contract chain. There is
> no oracle for "was the SLA honoured this month". Validators run the fetch
> and the LLM at the consensus layer and reach agreement on the **meaning**
> of the verdict — not merely its JSON shape.

---

## Try it (2 minutes)

1. Open <https://sla-enforcer.vercel.app>.
2. Install MetaMask; the app will offer to add Genlayer Studio Network
   (chainId 61999) on connect. Approve.
3. Open Genlayer Studio ([studio.genlayer.com](https://studio.genlayer.com/)),
   go to **Accounts**, and transfer some GEN to your MetaMask address so you
   can pay for the escrow + settle txs.
4. Browse the seeded agreements. Click **cloudflare-uptime-30d** (still
   ACTIVE) and hit **Settle now** — the AI jury will fetch the Cloudflare
   status page and render a verdict on-chain. Takes ~30–90s while validators
   reach consensus.
5. See the verdict + AI reason appear, and the escrow release automatically.

You can also create a fresh agreement pointed at any public status page and
write the SLA in your own words.

---

## How it works

```
Customer ── create_agreement(escrow, sla_text, evidence_url) ─▶ Escrow locked
                                                                     │
Anyone (after settle_after) ── settle() ─────────────────────────────┤
                                                                     ▼
                                    gl.nondet.web.render(evidence_url)  ← reads live status page
                                                                     ▼
                                    gl.nondet.exec_prompt(sla + evidence) ← AI jury
                                                                     ▼
                                    validator_fn re-runs the audit,
                                    verdict consensus on MEANING
                                                                     ▼
                    MET      → full escrow released to provider
                    BREACHED → penalty share to customer, remainder to provider
                    UNCLEAR  → escrow refunded to customer (no penalty)
```

**Meaning consensus, not shape consensus.** `validator_fn` re-runs the audit
and returns `True` only if its own verdict matches the leader's. Two
validators can differ on *how* they phrase the reason — but if they land on
different verdicts, they do not both pass. That is the design bar this
project targets: agreement on the *decision*, not on the JSON keys.

---

## Repository layout

```
contracts/
  sla_enforcer.py       # the Intelligent Contract
  storage_test.py       # 1-field sanity contract, deploy first on a fresh env
frontend/
  src/genlayer.ts       # genlayer-js client (real reads/writes, MetaMask signs)
  src/App.tsx           # full dApp UI
  src/styles.css
tests/
  test_sla_enforcer.py  # creation + settlement paths + gates (mocks the jury)
  conftest.py           # fixtures for the mocked jury
scripts/
  deploy.ts             # deploy the contract via genlayer-js
  seed.ts               # seed sample agreements + settle a MET + a BREACHED
docs/
  ARCHITECTURE.md, SECURITY.md
```

---

## Contract API

| Method | Type | Description |
|---|---|---|
| `create_agreement(id, provider, sla_text, evidence_url, penalty_bps, settle_after)` | write, payable | Customer funds the escrow. |
| `settle(id)` | write | Anyone can trigger after `settle_after`; runs the AI jury and releases escrow. |
| `get_agreement(id)` | view | Full agreement detail as JSON. |
| `list_agreements()` | view | Summary list as JSON. |
| `stats()` | view | Counts by status + total active escrow. |

Status codes: `0 ACTIVE`, `1 MET`, `2 BREACHED`, `3 UNCLEAR`.
`penalty_bps` is basis points 0–10000; on breach that share goes to the
customer and the remainder still goes to the provider. On UNCLEAR the customer
is refunded in full — evidence gap should not become an automatic provider
win.

---

## Deploying it yourself

### Studio (fastest)

1. Open <https://studio.genlayer.com/run-debug>.
2. **Settings → Reset Storage → Confirm**, then hard refresh.
3. Deploy `contracts/storage_test.py` first, call `bump`/`get` to verify the
   env works.
4. Deploy `contracts/sla_enforcer.py`.
5. Click the deploy tx → confirm **Result: SUCCESS** (not just *FINALIZED*).
6. Copy the address into `frontend/.env` as `VITE_CONTRACT_ADDRESS`.

### CLI

```bash
npm install
export DEPLOYER_PRIVATE_KEY=0x...   # a studionet key with GEN
npm run deploy                       # -> prints the deployed address
```

### Seed the demo

```bash
DEPLOYER_PRIVATE_KEY=0x<customer_pk>          \
PROVIDER_ADDRESS=0x<provider_address>         \
VITE_CONTRACT_ADDRESS=0x<contract_address>    \
npm run seed
```

The seed script creates three real agreements pointed at
[Vercel](https://www.vercel-status.com/),
[GitHub](https://www.githubstatus.com/), and
[Cloudflare](https://www.cloudflarestatus.com/) status pages, and settles two
of them so the app shows both a passing and a failing verdict on-chain.

---

## Running the frontend

```bash
cd frontend
cp .env.example .env    # set VITE_CONTRACT_ADDRESS
npm install
npm run dev
```

The frontend uses **genlayer-js** and connects to the injected wallet
(MetaMask). All signing is delegated to the wallet — no key is bundled into
the JavaScript. When you click **Connect wallet**, the app will offer to add
Genlayer Studio Network to MetaMask automatically.

---

## Testing

```bash
pip install genlayer-test
gltest tests/
```

Covered: create/list, MET (full release), BREACHED (penalty split), UNCLEAR
(refund), plus gates — too-early settle, double-settle, unknown agreement,
zero escrow, bad penalty bps, non-http URL, empty SLA.

---

## Status & disclaimers

Built for the GenLayer studionet during the Bradbury testnet phase. GenLayer
is in active development — runtime version pins, SDK APIs, and policies may
change; verify against the [official docs](https://docs.genlayer.com/) before
relying on anything here. Demonstration project, not audited for production
use.

## License

MIT
