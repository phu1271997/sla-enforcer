# v0.2.16
# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
from genlayer import *
import json


# -----------------------------------------------------------------------------
# SLA AUTO-ENFORCER
#
# Customer + provider lock funds into escrow against a natural-language SLA.
# At settlement, the contract reads the provider's public evidence page on-chain
# (gl.nondet.web.render) and an AI jury (gl.nondet.exec_prompt) decides
# whether the SLA was MET / BREACHED / UNCLEAR. Escrow releases automatically:
# MET  -> full escrow to provider
# BREACHED -> penalty share to customer, remainder to provider
# UNCLEAR  -> full refund to customer (no penalty assessed)
#
# Solidity cannot read a status page and interpret whether "99.9% uptime
# accounting for the maintenance carve-out" was met. That subjective judgement
# over live web evidence IS the enforcement.
# -----------------------------------------------------------------------------


STATUS_ACTIVE = u8(0)
STATUS_MET = u8(1)
STATUS_BREACHED = u8(2)
STATUS_UNCLEAR = u8(3)


@allow_storage
class Agreement:
    customer: Address
    provider: Address
    sla_text: str
    evidence_url: str
    escrow: u256
    penalty_bps: u256
    settle_after: u256
    status: u8
    reason: str
    settled: bool
    created_at: u256


class Contract(gl.Contract):
    agreements: TreeMap[str, Agreement]
    agreement_ids: DynArray[str]
    owner: Address

    def __init__(self):
        self.owner = gl.message.sender_address

    def _exists(self, agreement_id: str) -> bool:
        return agreement_id in self.agreements

    def _now(self) -> int:
        try:
            return int(gl.vm.get_timestamp().timestamp())
        except Exception:
            from datetime import datetime as _dt
            dt_str = gl.message_raw["datetime"].replace("Z", "+00:00")
            return int(_dt.fromisoformat(dt_str).timestamp())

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
        if self._exists(agreement_id):
            raise Exception("agreement_id already exists")
        if len(agreement_id) == 0 or len(agreement_id) > 64:
            raise Exception("agreement_id must be 1..64 chars")
        if len(sla_text) == 0:
            raise Exception("sla_text must not be empty")
        if len(sla_text) > 2000:
            raise Exception("sla_text must be <= 2000 chars")
        if not (evidence_url.startswith("http://") or evidence_url.startswith("https://")):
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
        a.created_at = u256(self._now())

        self.agreements[agreement_id] = a
        self.agreement_ids.append(agreement_id)

    @gl.public.write
    def settle(self, agreement_id: str) -> None:
        """
        Anyone can trigger settlement once `settle_after` has passed. Runs the
        AI jury and releases escrow per its verdict.
        """
        if not self._exists(agreement_id):
            raise Exception("unknown agreement_id")

        a = self.agreements[agreement_id]
        if a.settled:
            raise Exception("agreement already settled")

        now = self._now()
        if u256(now) < a.settle_after:
            raise Exception("too early to settle")

        url = a.evidence_url
        sla = a.sla_text

        # ---------------- non-deterministic audit ----------------
        # Both leader and each validator run this. Verdict consensus checks
        # the MEANING of the decision, not JSON shape.
        def _audit() -> dict:
            try:
                evidence = gl.nondet.web.render(url, mode="text")
            except Exception:
                return {"verdict": "UNCLEAR", "reason": "evidence URL unreachable"}
            evidence = evidence[:6000]

            prompt = f"""You are an impartial SLA auditor on a decentralized jury.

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
- Prefer measured data over marketing copy.

Respond with STRICT JSON only, no markdown, no prose:
{{"verdict": "MET" | "BREACHED" | "UNCLEAR", "reason": "<=240 chars"}}"""

            try:
                result = gl.nondet.exec_prompt(prompt, response_format="json")
                if isinstance(result, str):
                    result = json.loads(result)
                v = result.get("verdict", "")
                if v not in ("MET", "BREACHED", "UNCLEAR"):
                    return {"verdict": "UNCLEAR", "reason": "invalid verdict"}
                return {"verdict": v, "reason": str(result.get("reason", ""))[:240]}
            except Exception:
                return {"verdict": "UNCLEAR", "reason": "LLM output unparseable"}

        def leader_fn() -> str:
            return json.dumps(_audit())

        def validator_fn(leader_result) -> bool:
            # Meaning consensus: re-run the audit, agree only if verdicts match.
            # Reason wording is ignored on purpose.
            if not isinstance(leader_result, gl.vm.Return):
                return False
            payload = leader_result.calldata
            try:
                if isinstance(payload, str):
                    leader = json.loads(payload)
                elif isinstance(payload, dict):
                    leader = payload
                else:
                    return False
                leader_v = leader.get("verdict", "")
            except Exception:
                return False
            if leader_v not in ("MET", "BREACHED", "UNCLEAR"):
                return False
            try:
                mine = _audit()
                return mine.get("verdict", "") == leader_v
            except Exception:
                return False

        # gl.vm.run_nondet is the recommended sandboxed API on py-genlayer 0.2.x.
        # Fallback to run_nondet_unsafe only if the Studio build lacks it.
        try:
            raw = gl.vm.run_nondet(leader_fn, validator_fn)
        except AttributeError:
            raw = gl.vm.run_nondet_unsafe(leader_fn, validator_fn)

        # ---------------- deterministic settlement ----------------
        try:
            if isinstance(raw, dict):
                decision = raw
            else:
                decision = json.loads(raw)
        except Exception:
            decision = {"verdict": "UNCLEAR", "reason": "consensus payload unparseable"}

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
            to_customer = u256(total * a.penalty_bps // u256(10000))
            to_provider = u256(total - to_customer)
            self.agreements[agreement_id] = a
            if to_customer > u256(0):
                gl.get_contract_at(a.customer).emit_transfer(value=to_customer)
            if to_provider > u256(0):
                gl.get_contract_at(a.provider).emit_transfer(value=to_provider)
        else:
            a.status = STATUS_UNCLEAR
            self.agreements[agreement_id] = a
            if total > u256(0):
                gl.get_contract_at(a.customer).emit_transfer(value=total)

    @gl.public.view
    def get_agreement(self, agreement_id: str) -> str:
        if not self._exists(agreement_id):
            raise Exception("unknown agreement_id")
        a = self.agreements[agreement_id]
        return json.dumps(
            {
                "id": agreement_id,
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
                "created_at": str(a.created_at),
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
                    "customer": a.customer.as_hex,
                    "provider": a.provider.as_hex,
                    "escrow": str(a.escrow),
                    "penalty_bps": str(a.penalty_bps),
                    "status": int(a.status),
                    "settled": a.settled,
                    "sla_preview": a.sla_text[:80],
                }
            )
        return json.dumps(out)

    @gl.public.view
    def stats(self) -> str:
        counts = {"active": 0, "met": 0, "breached": 0, "unclear": 0}
        total_escrow = u256(0)
        for aid in self.agreement_ids:
            a = self.agreements[aid]
            s = int(a.status)
            if s == int(STATUS_ACTIVE):
                counts["active"] += 1
                total_escrow = u256(total_escrow + a.escrow)
            elif s == int(STATUS_MET):
                counts["met"] += 1
            elif s == int(STATUS_BREACHED):
                counts["breached"] += 1
            elif s == int(STATUS_UNCLEAR):
                counts["unclear"] += 1
        return json.dumps(
            {
                "total": len(self.agreement_ids),
                "counts": counts,
                "active_escrow": str(total_escrow),
            }
        )
