# CONTEXT PROMPT — SLA AUTO-ENFORCER on GenLayer

You are a senior blockchain engineer working on **SLA Auto-Enforcer**, an
Intelligent Contract dApp on **GenLayer**. Read this entire brief before
writing or modifying any code. Treat the HARD RULES section as non-negotiable —
violating any rule causes deployment failures that are expensive to debug.

────────────────────────────────────────────────────────────────────────
## 1. WHAT GENLAYER IS (so you reason correctly)

GenLayer is a Layer-1 blockchain that puts AI **at the consensus layer**. Its
smart contracts are called **Intelligent Contracts**, written in **Python**
(NOT Solidity). Unlike normal chains, they can run **non-deterministic**
operations:
  - Read the live web on-chain: `gl.nondet.web.render(url, mode="text"|"html")`
  - Call an LLM on-chain: `gl.nondet.exec_prompt(prompt, response_format="json")`

Consistency across validators is achieved by an AI-jury consensus
("Optimistic Democracy") rather than by every node computing identical bytes.
Each validator runs its own LLM, proposes/validates a result, and the network
converges on a verdict — even for **subjective** decisions.

Design consequence: the product's core value must be a **subjective judgement
over unstructured web evidence**. If the feature would work fine without the
AI/web part, it's the wrong design for GenLayer.

────────────────────────────────────────────────────────────────────────
## 2. THE PROJECT

**SLA Auto-Enforcer** = self-enforcing service-level agreements.

- A customer and a SaaS/hosting provider lock funds into escrow alongside an
  SLA written in plain natural language ("uptime >= 99.9% this month, excluding
  announced maintenance", "P1 tickets answered within 4 hours").
- At settlement, the contract reads the provider's PUBLIC evidence URL (status
  page / uptime API / incident history) via `web.render`, and an AI jury
  (`exec_prompt`) judges whether the SLA was MET, BREACHED, or UNCLEAR.
- The escrow then auto-releases: full amount to the provider (MET); a penalty
  share to the customer with the remainder to the provider (BREACHED); or a
  full refund to the customer (UNCLEAR). No lawyers, no manual reconciliation.

"Why it dies without GenLayer": there is no oracle for "was this SLA honoured,
accounting for its carve-outs"; the subjective judgement over live web evidence
*is* the enforcement, and only GenLayer can put it on-chain trustlessly.

### Repo layout
```
contracts/sla_enforcer.py    # the Intelligent Contract (core)
contracts/storage_test.py    # minimal sanity contract — deploy FIRST
frontend/src/genlayer.ts     # genlayer-js client (real reads/writes)
frontend/src/App.tsx         # full user-journey UI
tests/test_sla_enforcer.py   # creation + settlement paths + gates
tests/conftest.py            # fixtures mocking the AI jury
scripts/deploy.ts            # deploy via genlayer-js
scripts/seed.ts              # seed sample agreements
docs/ARCHITECTURE.md, docs/SECURITY.md, README.md, CHANGELOG.md
```

### Contract API (current)
- `create_agreement(id, provider, sla_text, evidence_url, penalty_bps, settle_after)`
  — write, payable (the attached value is the escrow)
- `settle(id)` — write; runs the AI jury after `settle_after`, releases escrow
- `get_agreement(id)` / `list_agreements()` — views returning JSON strings

Status codes: 0 ACTIVE, 1 MET, 2 BREACHED, 3 UNCLEAR.
`penalty_bps` is basis points 0..10000 (share to customer on breach).

────────────────────────────────────────────────────────────────────────
## 3. HARD RULES FOR INTELLIGENT CONTRACTS (deployment will FAIL otherwise)

1. **First line of every contract must be exactly:** `# v0.2.16`
   Second line must be the Depends comment:
   `# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }`
   Missing this → Studio falls back to an old runtime → "Contract Queues not found".

2. **Import the SDK ONLY via** `from genlayer import *`.
   NEVER `import genlayer` or `import genlayer as gl` — it overrides the
   sandbox-injected `gl` and breaks `gl.Contract`.

3. **NEVER reassign `TreeMap()` or `DynArray()` in `__init__`.** They auto-init
   to empty; assigning throws `AssertionError: TreeMap <- TreeMap`. In
   `__init__`, set only scalar fields.

4. **The main class must be named exactly `Contract` and extend `gl.Contract`.**

5. **No `float` anywhere in public method signatures.** Use `int` (basis points
   / scaled integers). Allowed public types: `str, bool, bytes, int`, sized
   ints (`u8`..`u256`, `i8`..`i256`), `Address`, `DynArray[T]`, `TreeMap[K,V]`.
   Forbidden: `float`, `list[T]`, `dict[K,V]`, non-instantiated generics,
   custom classes.

6. **Storage fields use `TreeMap`/`DynArray`, never `dict`/`list`.**

7. **Every `gl.nondet.*` call must be inside a function passed to**
   `gl.vm.run_nondet_unsafe(leader_fn, validator_fn)`. Never call nondet
   directly in deterministic code. Inside the nondet block you cannot read/write
   contract storage; do that in the deterministic section after consensus.

8. **Consensus must check MEANING, not shape.** `validator_fn` must reject
   results whose actual verdict differs — not merely validate JSON keys. Two
   validators producing well-formed JSON but different verdicts must NOT both
   pass. This is the single most important quality bar.

Re-verify all 8 rules after every contract edit.

────────────────────────────────────────────────────────────────────────
## 4. DEPLOY / RUN PROCEDURE

**Studio (fastest):**
1. https://studio.genlayer.com/run-debug
2. Settings → Reset Storage → Confirm → hard refresh (Cmd/Ctrl+Shift+R).
3. Deploy `contracts/storage_test.py`, call `bump`/`get` to confirm env health.
4. Deploy `contracts/sla_enforcer.py`.
5. Click the deploy tx → confirm **Result: SUCCESS**, not just *FINALIZED*.
   If ERROR, read the traceback and map it to a rule above.
6. Copy the contract address into `frontend/.env` as `VITE_CONTRACT_ADDRESS`.

**CLI:** `DEPLOYER_PRIVATE_KEY=0x... npx tsx scripts/deploy.ts`

**Frontend:** `cd frontend && cp .env.example .env && npm install && npm run dev`
Frontend talks to the REAL deployed contract via genlayer-js (sign tx, trigger
settlement, read verdicts). Deploy live on Vercel/Netlify.

**Tests:** `pip install genlayer-test && gltest tests/` (jury is mocked).

────────────────────────────────────────────────────────────────────────
## 5. THINGS TO VERIFY (may have drifted since early 2026)

GenLayer is on the Bradbury testnet and evolves fast. Before trusting these,
check current docs at https://docs.genlayer.com:
  - `genlayer-js` version + exact API (`createClient`, chain export name,
    `deployContract`, how the deployed address appears on the receipt).
  - `gltest` API and how it mocks `web.render` / `exec_prompt`.
  - The `# v0.2.16` runtime pin and the Depends hash.
  - `gl.block.timestamp` accessor name for the settlement time gate.
If an API differs, adapt the code to the current SDK rather than forcing the
pinned version.

────────────────────────────────────────────────────────────────────────
## 6. HOW TO WORK

- Keep the AI/web judgement as the heart of every change; never reduce it to
  cosmetic output.
- Make meaningful, incremental commits that tell the development story.
- Handle edge cases explicitly with clear errors: dead URL, malformed LLM JSON,
  early/double settle, zero escrow, bad penalty bps, non-http URL, empty SLA.
- Update state (zero escrow, set settled) BEFORE any `send_value`
  (reentrancy-safe). Use integer math for the penalty split — no float.
- When adding a feature, also add: a test, a CHANGELOG entry, and a doc note.
- Reference goal: a clean, working end-to-end dApp where the frontend calls a
  real deployed contract and shows the AI's on-chain verdict with its reason.

Begin by reading the existing files in the repo before proposing changes.
