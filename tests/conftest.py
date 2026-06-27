"""
Pytest fixtures mocking the non-deterministic SLA jury so settlement tests are
deterministic. Patches GenVM's nondet entrypoints to return a fixed verdict.
"""

import json
import pytest
from gltest.types import MockedWebResponseData


def _payload(verdict: str, reason: str) -> str:
    return json.dumps({"verdict": verdict, "reason": reason})


@pytest.fixture
def monkeypatch_jury_met(direct_vm):
    """Force every audit to return MET."""
    web_response: MockedWebResponseData = {
        "method": "GET",
        "status": 200,
        "body": "Monthly uptime: 99.96%. No SLA-impacting incidents."
    }
    direct_vm.mock_web(".*", web_response)
    direct_vm.mock_llm(".*", _payload("MET", "Measured uptime exceeds the 99.9% threshold."))
    yield
    direct_vm.clear_mocks()


@pytest.fixture
def monkeypatch_jury_breached(direct_vm):
    """Force every audit to return BREACHED."""
    web_response: MockedWebResponseData = {
        "method": "GET",
        "status": 200,
        "body": "Major outage 6h on Jun 12. Monthly uptime: 98.7%."
    }
    direct_vm.mock_web(".*", web_response)
    direct_vm.mock_llm(".*", _payload("BREACHED", "Uptime 98.7% is below the 99.9% commitment."))
    yield
    direct_vm.clear_mocks()


@pytest.fixture
def monkeypatch_jury_unclear(direct_vm):
    """Force every audit to return UNCLEAR."""
    web_response: MockedWebResponseData = {
        "method": "GET",
        "status": 200,
        "body": "Marketing homepage with no uptime data."
    }
    direct_vm.mock_web(".*", web_response)
    direct_vm.mock_llm(".*", _payload("UNCLEAR", "Evidence does not report the metrics named in the SLA."))
    yield
    direct_vm.clear_mocks()
