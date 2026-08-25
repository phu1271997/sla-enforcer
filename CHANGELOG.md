# Changelog

## [0.2.0] — meaning consensus + wallet-signed dApp

### Contract
- **Consensus now checks meaning, not shape.** `validator_fn` re-runs the
  audit and agrees only when its verdict matches the leader's. Two validators
  that produce schema-valid JSON but disagree on the verdict no longer both
  pass — that was the anti-pattern of v0.1.
- Switched from `gl.vm.run_nondet_unsafe` to the sandboxed
  `gl.vm.run_nondet`, with an `AttributeError` fallback for older Studio
  builds.
- Added `stats()` view (counts by status + total active escrow) so the app
  can render live KPIs without paging every agreement.
- Added `created_at` timestamp on `Agreement`.
- Time gate now uses `gl.vm.get_timestamp()` where available, falling back to
  `gl.message_raw["datetime"]`.
- Tighter input validation on `agreement_id` and `sla_text` length.

### Frontend
- Removed the in-browser burner key — the app now connects to MetaMask and
  auto-adds/switches to Genlayer Studio Network (chainId 61999).
- Wallet address, network, and native GEN balance surfaced in the top bar.
- Sample SLA presets pointed at real public status pages (Vercel, GitHub,
  Cloudflare) so a first-time visitor can try the flow without inventing an
  SLA.
- Dedicated loading state during consensus waits, with an explicit note that
  jury runs are slower than a normal tx.
- Explorer links on every settled tx and on the contract itself.
- Dark theme with a design system, responsive layout, empty-state help.

### Scripts
- `scripts/deploy.ts` reports the Explorer URL of the deployed contract.
- `scripts/seed.ts` seeds three real agreements and settles two of them so
  the live app shows both a passing and a failing verdict on-chain (no
  pretend records).

### Docs
- README, ARCHITECTURE.md, and SECURITY.md updated to reflect the meaning
  consensus and the MetaMask-based dApp flow.
- Deployed contract address recorded in the README.

## [0.1.0] — initial release
- Intelligent Contract `Contract` (SLA Auto-Enforcer): create, settle.
- AI jury reads a provider's public status page and renders MET / BREACHED /
  UNCLEAR against a natural-language SLA.
- Automatic escrow release: full to provider (MET), penalty split (BREACHED),
  refund to customer (UNCLEAR).
- genlayer-js frontend covering the full user journey.
- Deploy + seed scripts.
- Test suite: creation, all three settlement paths, and timing / permission
  gates.
- Docs: ARCHITECTURE, SECURITY.
