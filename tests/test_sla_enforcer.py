"""
Test suite for the SLA Auto-Enforcer Intelligent Contract.
Runs in-memory and mocks the non-deterministic web.render / exec_prompt calls.

Run with:
    gltest tests/
"""

import json
import pytest

CONTRACT = "sla_enforcer.py"

STATUS_ACTIVE = 0
STATUS_MET = 1
STATUS_BREACHED = 2
STATUS_UNCLEAR = 3


@pytest.fixture
def contract(direct_deploy):
    # Deploy using direct mode helper
    return direct_deploy(CONTRACT)


# ── creation ──────────────────────────────────────────────────────────────────
def test_create_and_list(direct_vm, contract, direct_alice):
    direct_vm.value = 10000
    contract.create_agreement(
        "a1", direct_alice.as_hex, "Uptime >= 99.9% in June", "https://prov.example/status", 5000, 0
    )
    listed = json.loads(contract.list_agreements())
    assert len(listed) == 1 and listed[0]["id"] == "a1"
    assert listed[0]["status"] == STATUS_ACTIVE


def test_zero_escrow_rejected(direct_vm, contract, direct_alice):
    direct_vm.value = 0
    with pytest.raises(Exception, match="escrow must be funded with a non-zero value"):
        contract.create_agreement(
            "a2", direct_alice.as_hex, "SLA", "https://x.example", 5000, 0
        )


def test_bad_penalty_rejected(direct_vm, contract, direct_alice):
    direct_vm.value = 100
    with pytest.raises(Exception, match="penalty_bps must be within 0..10000"):
        contract.create_agreement(
            "a3", direct_alice.as_hex, "SLA", "https://x.example", 20000, 0
        )


def test_non_http_url_rejected(direct_vm, contract, direct_alice):
    direct_vm.value = 100
    with pytest.raises(Exception, match="evidence_url must be an http"):
        contract.create_agreement(
            "a4", direct_alice.as_hex, "SLA", "ftp://x.example", 5000, 0
        )


def test_empty_sla_rejected(direct_vm, contract, direct_alice):
    direct_vm.value = 100
    with pytest.raises(Exception, match="sla_text must not be empty"):
        contract.create_agreement(
            "a5", direct_alice.as_hex, "", "https://x.example", 5000, 0
        )


# ── settlement: MET → full release to provider ────────────────────────────────
def test_settle_met_releases_to_provider(direct_vm, contract, monkeypatch_jury_met, direct_alice):
    direct_vm.value = 10000
    contract.create_agreement(
        "m1", direct_alice.as_hex, "Uptime >= 99.9%", "https://prov.example/status", 5000, 0
    )
    contract.settle("m1")
    a = json.loads(contract.get_agreement("m1"))
    assert a["status"] == STATUS_MET
    assert int(a["escrow"]) == 0
    assert a["settled"] is True


# ── settlement: BREACHED → penalty split ──────────────────────────────────────
def test_settle_breached_splits_penalty(direct_vm, contract, monkeypatch_jury_breached, direct_alice):
    direct_vm.value = 10000
    # 30% penalty to customer on breach.
    contract.create_agreement(
        "b1", direct_alice.as_hex, "p1 < 4h response", "https://prov.example/status", 3000, 0
    )
    contract.settle("b1")
    a = json.loads(contract.get_agreement("b1"))
    assert a["status"] == STATUS_BREACHED
    assert int(a["escrow"]) == 0
    assert a["settled"] is True


# ── settlement: UNCLEAR → refund customer ─────────────────────────────────────
def test_settle_unclear_refunds_customer(direct_vm, contract, monkeypatch_jury_unclear, direct_alice):
    direct_vm.value = 7000
    contract.create_agreement(
        "u1", direct_alice.as_hex, "SLA", "https://prov.example/status", 5000, 0
    )
    contract.settle("u1")
    a = json.loads(contract.get_agreement("u1"))
    assert a["status"] == STATUS_UNCLEAR
    assert a["settled"] is True


# ── gates ─────────────────────────────────────────────────────────────────────
def test_settle_too_early_rejected(direct_vm, contract, monkeypatch_jury_met, direct_alice):
    direct_vm.value = 100
    contract.create_agreement(
        "t1", direct_alice.as_hex, "SLA", "https://prov.example/status", 5000, 9999999999
    )
    with pytest.raises(Exception, match="too early to settle"):
        contract.settle("t1")


def test_double_settle_rejected(direct_vm, contract, monkeypatch_jury_met, direct_alice):
    direct_vm.value = 100
    contract.create_agreement(
        "d1", direct_alice.as_hex, "SLA", "https://prov.example/status", 5000, 0
    )
    contract.settle("d1")
    with pytest.raises(Exception, match="agreement already settled"):
        contract.settle("d1")


def test_settle_unknown_rejected(direct_vm, contract):
    with pytest.raises(Exception, match="unknown agreement_id"):
        contract.settle("nope")
