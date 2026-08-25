# GENLAYER PROJECT EXPLORER — SUBMISSION DRAFT

**Project:** SLA Auto-Enforcer · **Prepared:** 2026-08-25 · **Status: READY TO SUBMIT**

---

## Project name

SLA Auto-Enforcer

## Primary category

**Dispute Resolution**

The contract's job is to render a verdict on a disputed commitment (was the
SLA honoured?) and enforce it by moving escrowed funds. GenLayer positions
itself as the "adjudication layer" and this maps cleanly onto that.

Not `AI & Agents` — that label is generic across the catalog, the listing
would get lost, and the app is not an agent product.
Not `Marketplaces` — the customers of this contract might run a marketplace,
but the contract itself is not one.

## Category tags

**Category tag 1: Evidence Assessment** — every settlement calls
`settle(id)`, which passes the agreement's `evidence_url` to
`gl.nondet.web.render(url)` and then hands the page text to
`gl.nondet.exec_prompt(...)`. The verdict is a direct assessment of that
evidence against the SLA text.

**Category tag 2: Escrow Claims** — `create_agreement(...)` is a
`@gl.public.write.payable` method that locks the attached `msg.value` into an
`Agreement` record. `settle(id)` releases that escrow deterministically:
full to provider on MET; `total * penalty_bps // 10000` to customer with the
remainder to provider on BREACHED; full refund to customer on UNCLEAR.

**Rejected tags:**
- *Moderation Appeals* — there is no moderation action for the contract to
  review.
- *License Claims* — the contract never reads or reasons about license
  terms.
- *Appeal Review* — a second-round jury is intentional future work, not part
  of the current contract.
- *Jury Selection* — validators are selected by GenLayer, not by this app;
  naming the LLM step "AI jury" in the UI does not count.

## Logo

Files in the repo:

- `frontend/public/logo-1024.png` (1024×1024, ~1.0 MB) — the sharper file
- `frontend/public/logo-512.png` (512×512, ~288 KB) — lighter alternative
- `frontend/public/logo.svg` — source

Concept: purple gradient shield on a dark rounded tile, containing a check
mark (verdict) layered over three subtle horizontal bars (SLA metric).
Opaque background, no text, reads at 128 px.

Upload the 1024 PNG to the Portal.

## One-liner (140 chars / cap 180)

> Escrow funds against a plain-language SLA. An AI jury reads the provider's
> public status page on-chain and settles the payout automatically.

## Description (972 chars / cap 1000)

> SLA Auto-Enforcer lets a customer and a provider lock funds into escrow
> against a service-level agreement written in plain English — e.g. "uptime
> >= 99.9% over the last 30 days, excluding announced maintenance".
>
> At settlement, the contract fetches the provider's public status page
> on-chain via gl.nondet.web.render and asks a decentralized AI jury to
> decide MET, BREACHED, or UNCLEAR. The escrow releases automatically: full
> amount to the provider on MET, a penalty share to the customer on
> BREACHED, full refund on UNCLEAR.
>
> Built for SaaS operators, hosting customers, and anyone signing an SLA
> they cannot cheaply audit. No lawyers, no manual reconciliation, no
> off-chain oracle to trust.
>
> The core value is impossible on Solidity: reading unstructured web
> evidence and judging a natural-language commitment with its carve-outs.
> Validators re-run the audit and agree only when their verdicts match, so
> consensus is on the meaning of the decision, not on JSON shape.

## How to try it

**Prerequisites**

- MetaMask installed.
- Reading the seeded agreements needs no wallet.
- To settle an agreement or create your own, a MetaMask wallet on Genlayer
  Studio Network (chainId 61999) with a bit of GEN. Fund it from Genlayer
  Studio → *Accounts* by transferring GEN to your address (a couple of tokens
  is plenty; one `settle` costs well under 1 GEN, escrow amounts are chosen
  by you and can be tiny — the seed uses 1,000,000 wei).

**Step 1 — Open the app and read the seeded agreements.**
Visit https://sla-enforcer.vercel.app. The Agreements panel lists four
items pointed at real public status pages. Two are already settled — one
`SLA met`, one `Breached` — one is `Unclear`, and one is still `Active`.
This works without connecting a wallet.

**Step 2 — Read a settled verdict.**
Click `github-api-99pct-30d`. You will see the SLA text, the evidence URL
(githubstatus.com), the verdict (SLA met), and the AI's written reason
quoting GitHub's actual uptime numbers. Click "View contract on Explorer"
to open the address page on explorer-studio.genlayer.com.

**Step 3 — Connect a funded MetaMask wallet.**
Click "Connect wallet" in the top bar. MetaMask will prompt to add Genlayer
Studio Network — approve. Your address, network status, and native GEN
balance appear.

**Step 4 — Settle the ACTIVE agreement.**
Click `cloudflare-uptime-30d` in the list, then "Settle now (run AI jury)".
A loading strip explains that the jury is fetching cloudflarestatus.com and
that consensus takes ~30–90 s. Sign the transaction in MetaMask.

**Step 5 — See the verdict + payout.**
When consensus finalizes, the item's status flips to `SLA met` / `Breached`
/ `Unclear`, the AI reason appears, and the escrow zeroes out. A link to
the settlement transaction is surfaced — click it to see
`GENVM RESULT: SUCCESS` and `CONSENSUS RESULT: Accepted` on Explorer.

**Expected end state:** the `cloudflare-uptime-30d` row is settled with a
verdict and an AI-written reason, and the corresponding counter in the top
stats bar increments.

**If something goes wrong**
- `insufficient funds` — transfer more GEN to your address from Genlayer
  Studio → Accounts.
- The top bar shows a "Wrong network" pill — click "Switch".
- Settle appears to hang past ~2 min — refresh; consensus may already have
  finalized.

## Expected verification outcome (477 chars / cap 500)

> The Agreements panel lists four items with status badges:
> github-api-99pct-30d shows "SLA met" with an AI reason quoting GitHub's
> 99.8% API uptime; impossible-999999-sla shows "Breached" with a reason
> citing incident data; vercel-uptime-30d shows "Unclear";
> cloudflare-uptime-30d is still "Active". Settling the active item creates
> a tx whose Explorer page shows GENVM RESULT SUCCESS and CONSENSUS RESULT
> Accepted, and the item transitions to a settled state with an AI reason.

## Contract link

https://explorer-studio.genlayer.com/address/0x69A979C15C87D3f791Cb22D79d29eF3e6aba0ddE

- **Address:** `0x69A979C15C87D3f791Cb22D79d29eF3e6aba0ddE`
- **Network:** studionet (chainId 61999)
- **Status:** **Preview** (deployed on Genlayer Studio; not testnet)
- **Verified live** at 2026-08-25: Explorer shows 12+ transactions with
  `GENVM RESULT: SUCCESS` and `CONSENSUS RESULT: Accepted`, and
  `gen_getContractSchema` returns the full method list
  (`create_agreement`, `settle`, `get_agreement`, `list_agreements`,
  `stats`).

Only one contract — no auxiliary contracts to list.

## Website

https://sla-enforcer.vercel.app

## GitHub

https://github.com/phu1271997/sla-enforcer

## Community links (optional)

Leave blank.

---

## Pre-submission checklist

**Truthfulness**
- [x] Every feature in the description works on the live URL right now.
- [x] No feature promised that is not built.
- [x] Status Preview matches the deploy network (studionet).
- [x] Each category tag maps to a concrete method in the contract.

**Deploy state**
- [x] All commits pushed (main @ `45b6b45`).
- [x] Vercel production redeployed, bundle contains the new contract
      address (verified via curl on the built JS).
- [x] `gen_getContractSchema` returns all 5 methods.
- [x] Explorer address page renders 12+ transactions with SUCCESS/Accepted.

**End-to-end test**
- [x] Seed data: 1 MET, 1 BREACHED, 1 UNCLEAR, 1 ACTIVE — all on-chain.
- [x] Live URL opens in incognito without a wallet, seeded agreements
      visible.
- [x] Full "How to try it" walkthrough exercised end-to-end.

**Assets & limits**
- [x] Logo PNG 1024×1024, ~1.0 MB (< 2 MB cap).
- [x] One-liner 140 chars (≤ 180).
- [x] Description 972 chars (≤ 1000).
- [x] Expected verification outcome 477 chars (≤ 500).
- [x] Website + GitHub both provided.

**Consequences understood**
- [x] Changes requested = one edit round, 14-day window.
- [x] Declined = no self-service resubmit.
- [x] One Projects contribution → one Explorer entry.
