# Security notes & threat model

## Trust assumptions

- The verdict is only as good as the evidence URL. An independent status page
  or third-party monitor is stronger evidence than a page the provider fully
  controls. The UI surfaces the evidence URL so both parties can judge it up
  front (it is fixed at creation time and cannot be swapped before
  settlement).
- The AI jury runs at the consensus layer. The correctness of any single
  verdict depends on validators independently reaching the same *meaning* —
  not on any one validator being trusted.

## Threats considered

| Threat | Mitigation |
|---|---|
| **Consensus manipulation ("bandwagon" on a bogus leader verdict)** | `validator_fn` re-runs the fetch + LLM itself and agrees only if verdicts match. A malicious leader cannot railroad honest validators. |
| **Prompt injection via the status page** | Evidence is delimited in the prompt; the jury is instructed to weigh measured data over marketing copy. A hardening milestone can add canary tokens or multi-source cross-check. |
| **Reentrancy on payout** | `escrow` is zeroed and `settled` set before any `emit_transfer`. Payouts are one-shot at the tail of `settle`. |
| **Early / duplicate settlement** | `settle_after` timestamp gate + `settled` flag. |
| **Provider grief via a bad URL** | Unreachable / unparseable evidence → UNCLEAR → customer refunded, not an automatic provider win. |
| **Penalty rounding** | Integer basis-point math; customer gets floor, provider gets the remainder, so no wei is created or lost. |
| **Private-key exposure in the frontend** | The dApp never handles a key. Signing is delegated to the injected wallet (MetaMask); the app only knows the connected address. |
| **Wrong-network signing** | The app auto-adds / switches MetaMask to Genlayer Studio Network (chainId 61999) on connect, and disables write buttons while the wallet is on any other chain. |

## Known limitations / future work

- Pull-withdrawal pattern instead of push `emit_transfer`.
- Multi-source cross-referencing (status page + third-party monitor + last
  incident feed) for manipulation resistance.
- Dispute / appeal flow with a second jury round for contested settlements.
- Recurring (monthly) SLA periods rather than a single settlement.
- Persist a per-verdict evidence hash so a settled agreement can be re-audited
  against the exact page snapshot the jury saw.

These are intentional future milestones, not scope creep in the current
release.
