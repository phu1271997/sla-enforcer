# Changelog

## [0.1.0] — initial release
- Intelligent Contract `Contract` (SLA Auto-Enforcer): create, settle.
- AI jury reads a provider's public status page and renders MET / BREACHED /
  UNCLEAR against a natural-language SLA.
- Automatic escrow release: full to provider (MET), penalty split (BREACHED),
  refund to customer (UNCLEAR).
- genlayer-js frontend covering the full user journey.
- Deploy + seed scripts.
- Test suite: creation, all three settlement paths, and timing/permission gates.
- Docs: ARCHITECTURE, SECURITY.
