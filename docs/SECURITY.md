# Security notes & threat model

## Trust assumptions
- The verdict is only as good as the evidence URL. An independent status page
  or third-party monitor is stronger evidence than a page the provider fully
  controls. The UI surfaces the evidence URL so both parties can judge it up
  front (it is fixed at creation time and cannot be swapped before settlement).

## Threats considered

| Threat | Mitigation |
|---|---|
| **Prompt injection** via the status page | Evidence is delimited; the jury is told to weigh measured data over marketing copy. A hardening milestone can add canary tokens / multi-source cross-check. |
| **Reentrancy on payout** | `escrow` zeroed and `settled` set before any `send_value`. |
| **Early/duplicate settlement** | `settle_after` timestamp gate + `settled` flag. |
| **Provider grief via bad URL** | Unreachable/unparseable evidence → UNCLEAR → customer refunded, not an automatic provider win. |
| **Penalty rounding** | Integer basis-point math; customer gets floor, provider gets the remainder, so no wei is created or lost. |

## Known limitations / future work
- Pull-withdrawal pattern instead of push `send_value`.
- Multi-source cross-referencing (status page + third-party monitor) for
  manipulation resistance.
- Dispute/appeal flow with a second jury round for contested settlements.
- Recurring (monthly) SLA periods rather than a single settlement.

These are intentionally future milestones rather than scope creep.
