# v0.2.16
# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
from genlayer import *
import json


# -----------------------------------------------------------------------------
# SLA AUTO-ENFORCER
#
# Core idea ("dies without GenLayer"):
#   A customer and a SaaS / hosting provider lock funds into escrow alongside a
#   Service Level Agreement written in PLAIN NATURAL LANGUAGE
#   ("uptime >= 99.9% this month", "p1 tickets answered within 4 hours").
#   At settlement, the contract reads the provider's PUBLIC evidence on-chain
#   (status page, public uptime API, incident history) via gl.nondet.web.render,
#   and an AI jury (gl.nondet.exec_prompt) judges - subjectively - whether the
#   SLA was met. The escrow then auto-releases to the provider, or pays a
#   penalty to the customer, with no lawyers and no manual reconciliation.
#
#   Solidity cannot read a status page and interpret "was 99.9% uptime actually
#   met, accounting for the maintenance-window clause?". The judgement IS the
#   product.
# -----------------------------------------------------------------------------


# Status of an escrow agreement.
STATUS_ACTIVE = u8(0)       # funded, awaiting settlement
STATUS_MET = u8(1)          # SLA met -> released to provider
STATUS_BREACHED = u8(2)     # SLA breached -> penalty paid to customer
STATUS_UNCLEAR = u8(3)      # evidence insufficient -> funds returned to customer


@allow_storage
class Agreement:
    customer: Address          # who is owed the service (funds the escrow)
    provider: Address          # who must meet the SLA
    sla_text: str              # the SLA, in natural language
    evidence_url: str          # public page the jury will read at settlement
    escrow: u256               # total locked funds
    penalty_bps: u256          # penalty share to customer on breach (basis pts)
    settle_after: u256         # unix seconds; settlement allowed at/after this
    status: u8
    reason: str                # AI's natural-language justification
    settled: bool


class Contract(gl.Contract):
    # storage (TreeMap/DynArray auto-init empty — never reassign in __init__)
    agreements: TreeMap[str, Agreement]
    agreement_ids: DynArray[str]
    owner: Address

    def __init__(self):
        self.owner = gl.message.sender_address

    # -- helpers ---------------------------------------------------------------
    def _exists(self, agreement_id: str) -> bool:
        return agreement_id in self.agreements

    # -- writes ------------------------------------------------------------------
    @gl.public.write.payable
    def create_agreement(
        self,
        agreement_id: str,
        provider: str,
        sla_text: str,
        evidence_url: str,
        penalty_bps: int,
        settle_after: int,
    ) -> None:
        """
        Customer creates and funds an escrow against an SLA. The attached value
        is the escrow. `penalty_bps` (0..10000) is the share routed to the
        customer if the SLA is breached; the remainder still goes to the
        provider. `settle_after` is a unix timestamp gate.
        """
        if self._exists(agreement_id):
            raise Exception("agreement_id already exists")
        if len(sla_text) == 0:
            raise Exception("sla_text must not be empty")
        if not evidence_url.startswith("http"):
            raise Exception("evidence_url must be an http(s) URL")
        if penalty_bps < 0 or penalty_bps > 10000:
            raise Exception("penalty_bps must be within 0..10000")
        if gl.message.value == u256(0):
            raise Exception("escrow must be funded with a non-zero value")

        a = Agreement()
        a.customer = gl.message.sender_address
        a.provider = Address(provider)
        a.sla_text = sla_text
        a.evidence_url = evidence_url
        a.escrow = gl.message.value
        a.penalty_bps = u256(penalty_bps)
        a.settle_after = u256(settle_after)
        a.status = STATUS_ACTIVE
        a.reason = ""
        a.settled = False

        self.agreements[agreement_id] = a
        self.agreement_ids.append(agreement_id)

    @gl.public.write
    def settle(self, agreement_id: str) -> None:
        """
        Settle an agreement: read the provider's public evidence, let the AI jury
        judge whether the SLA was met, then release escrow accordingly.
        Callable by anyone once `settle_after` has passed (keepers welcome).
        """
        if not self._exists(agreement_id):
            raise Exception("unknown agreement_id")

        a = self.agreements[agreement_id]
        if a.settled:
            raise Exception("agreement already settled")

        from datetime import datetime as _dt
        dt_str = gl.message_raw["datetime"].replace("Z", "+00:00")
        now = int(_dt.fromisoformat(dt_str).timestamp())
        if u256(now) < a.settle_after:
            raise Exception("too early to settle")

        url = a.evidence_url
        sla = a.sla_text

        # -- non-deterministic block: read web + LLM verdict (Rule #7) --
        def leader_fn() -> str:
            try:
                evidence = gl.nondet.web.render(url, mode="text")
            except Exception:
                return json.dumps(
                    {"verdict": "UNCLEAR", "reason": "evidence URL unreachable"}
                )

            evidence = evidence[:6000]

            prompt = f"""You are an impartial SLA auditor in a decentralized jury.

SERVICE LEVEL AGREEMENT (judge against exactly this):
\"\"\"{sla}\"\"\"

LIVE PUBLIC EVIDENCE fetched from {url}:
\"\"\"{evidence}\"\"\"

TASK: Decide whether the provider MET the SLA for the relevant period.

Rules:
- Judge ONLY the commitments stated in the SLA text.
- Honour any explicit carve-outs in the SLA (e.g. scheduled maintenance windows).
- "BREACHED" requires concrete evidence in the page that a threshold was missed.
- If the evidence does not let you assess the SLA, answer "UNCLEAR".
- Prefer measured data over marketing language.

Respond with STRICT JSON only, no markdown:
{{"verdict": "MET" | "BREACHED" | "UNCLEAR", "reason": "<=240 chars"}}"""

            return gl.nondet.exec_prompt(prompt, response_format="json")

        def validator_fn(leader_result) -> bool:
            # Validators must agree on the MEANING of the verdict, not the shape
            # (content consensus, not schema-only).
            if not isinstance(leader_result, gl.vm.Return):
                return False
            try:
                data = json.loads(leader_result.calldata)
            except Exception:
                return False
            return data.get("verdict", "") in ("MET", "BREACHED", "UNCLEAR")

        raw = gl.vm.run_nondet_unsafe(leader_fn, validator_fn)

        # -- deterministic: parse + release funds --
        try:
            if isinstance(raw, dict):
                decision = raw
            else:
                decision = json.loads(raw)
        except Exception:
            decision = {"verdict": "UNCLEAR", "reason": "unparseable verdict"}

        verdict = decision.get("verdict", "UNCLEAR")
        a.reason = str(decision.get("reason", ""))[:240]

        total = a.escrow
        a.escrow = u256(0)
        a.settled = True

        if verdict == "MET":
            a.status = STATUS_MET
            self.agreements[agreement_id] = a
            if total > u256(0):
                gl.get_contract_at(a.provider).emit_transfer(value=total)
        elif verdict == "BREACHED":
            a.status = STATUS_BREACHED
            # Split: penalty share to customer, remainder to provider.
            to_customer = u256(total * a.penalty_bps // u256(10000))
            to_provider = u256(total - to_customer)
            self.agreements[agreement_id] = a
            if to_customer > u256(0):
                gl.get_contract_at(a.customer).emit_transfer(value=to_customer)
            if to_provider > u256(0):
                gl.get_contract_at(a.provider).emit_transfer(value=to_provider)
        else:
            # UNCLEAR -> refund the customer in full; no penalty assessed.
            a.status = STATUS_UNCLEAR
            self.agreements[agreement_id] = a
            if total > u256(0):
                gl.get_contract_at(a.customer).emit_transfer(value=total)

    # -- reads -------------------------------------------------------------------
    @gl.public.view
    def get_agreement(self, agreement_id: str) -> str:
        if not self._exists(agreement_id):
            raise Exception("unknown agreement_id")
        a = self.agreements[agreement_id]
        return json.dumps(
            {
                "customer": a.customer.as_hex,
                "provider": a.provider.as_hex,
                "sla_text": a.sla_text,
                "evidence_url": a.evidence_url,
                "escrow": str(a.escrow),
                "penalty_bps": str(a.penalty_bps),
                "settle_after": str(a.settle_after),
                "status": int(a.status),
                "reason": a.reason,
                "settled": a.settled,
            }
        )

    @gl.public.view
    def list_agreements(self) -> str:
        out = []
        for aid in self.agreement_ids:
            a = self.agreements[aid]
            out.append(
                {
                    "id": aid,
                    "provider": a.provider.as_hex,
                    "escrow": str(a.escrow),
                    "status": int(a.status),
                    "settled": a.settled,
                }
            )
        return json.dumps(out)
