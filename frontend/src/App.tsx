// src/App.tsx
// SLA Auto-Enforcer — main UI. Full user journey:
//   browse agreements → create + fund escrow against an SLA → settle (AI jury
//   reads the status page) → see verdict + auto-payout.

import { useEffect, useState } from "react";
import {
  listAgreements,
  getAgreement,
  createAgreement,
  settle,
  STATUS_LABEL,
  type AgreementSummary,
  type AgreementDetail,
} from "./genlayer";

const statusColor: Record<number, string> = {
  0: "#0969da",
  1: "#1a7f37",
  2: "#cf222e",
  3: "#9a6700",
};

export default function App() {
  const [items, setItems] = useState<AgreementSummary[]>([]);
  const [selected, setSelected] = useState<AgreementDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");

  const [form, setForm] = useState({
    id: "",
    provider: "",
    slaText: "",
    evidenceUrl: "",
    penaltyBps: "3000",
    settleAfter: "0",
    escrow: "10000",
  });

  async function refresh() {
    try {
      setItems(await listAgreements());
    } catch {
      setStatus("Could not load agreements. Is the contract address set?");
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function onCreate() {
    setLoading(true);
    setStatus("Creating agreement + funding escrow on-chain…");
    try {
      await createAgreement({
        id: form.id.trim(),
        provider: form.provider.trim(),
        slaText: form.slaText.trim(),
        evidenceUrl: form.evidenceUrl.trim(),
        penaltyBps: parseInt(form.penaltyBps || "0", 10),
        settleAfter: parseInt(form.settleAfter || "0", 10),
        escrow: BigInt(form.escrow || "0"),
      });
      setStatus("Agreement created ✓");
      setForm({ ...form, id: "", provider: "", slaText: "", evidenceUrl: "" });
      await refresh();
    } catch (e: any) {
      setStatus("Create failed: " + (e?.message ?? String(e)));
    } finally {
      setLoading(false);
    }
  }

  async function onSettle(id: string) {
    setLoading(true);
    setStatus(
      "Settling on-chain… the AI jury is reading the provider's status page and reaching consensus. This can take a moment."
    );
    try {
      await settle(id);
      const detail = await getAgreement(id);
      setSelected(detail);
      setStatus(`Verdict: ${STATUS_LABEL[detail.status]} — ${detail.reason}`);
      await refresh();
    } catch (e: any) {
      setStatus("Settle failed: " + (e?.message ?? String(e)));
    } finally {
      setLoading(false);
    }
  }

  async function onSelect(id: string) {
    setSelected(await getAgreement(id));
  }

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", maxWidth: 920, margin: "0 auto", padding: 24 }}>
      <header style={{ marginBottom: 24 }}>
        <h1 style={{ margin: 0 }}>⚙️ SLA Auto-Enforcer</h1>
        <p style={{ color: "#555", marginTop: 4 }}>
          Lock funds into escrow against a service-level agreement written in plain
          language. At settlement, an AI jury reads the provider's public status
          page on-chain and decides whether the SLA was met — then the escrow
          releases to the provider, or pays a penalty to the customer.
          No lawyers, no manual reconciliation.
        </p>
      </header>

      {status && (
        <div style={{ background: "#f4f4f4", padding: 12, borderRadius: 8, marginBottom: 16, fontSize: 14 }}>
          {loading ? "⏳ " : ""}
          {status}
        </div>
      )}

      <section style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
        <div>
          <h2>Create an agreement</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <input placeholder="Unique id (e.g. initech-june)" value={form.id}
              onChange={(e) => setForm({ ...form, id: e.target.value })} />
            <input placeholder="Provider address (0x…)" value={form.provider}
              onChange={(e) => setForm({ ...form, provider: e.target.value })} />
            <textarea placeholder="SLA in plain language (e.g. Uptime >= 99.9% in June, excluding scheduled maintenance)" rows={3} value={form.slaText}
              onChange={(e) => setForm({ ...form, slaText: e.target.value })} />
            <input placeholder="Public evidence URL (status page, https://…)" value={form.evidenceUrl}
              onChange={(e) => setForm({ ...form, evidenceUrl: e.target.value })} />
            <label style={{ fontSize: 13, color: "#666" }}>Penalty to customer on breach (basis points, 0–10000)</label>
            <input placeholder="3000 = 30%" value={form.penaltyBps}
              onChange={(e) => setForm({ ...form, penaltyBps: e.target.value })} />
            <label style={{ fontSize: 13, color: "#666" }}>Settle after (unix timestamp, 0 = anytime)</label>
            <input placeholder="0" value={form.settleAfter}
              onChange={(e) => setForm({ ...form, settleAfter: e.target.value })} />
            <input placeholder="Escrow amount" value={form.escrow}
              onChange={(e) => setForm({ ...form, escrow: e.target.value })} />
            <button disabled={loading} onClick={onCreate}>Fund &amp; create</button>
          </div>
        </div>

        <div>
          <h2>Agreements</h2>
          {items.length === 0 && <p style={{ color: "#888" }}>No agreements yet.</p>}
          <ul style={{ listStyle: "none", padding: 0 }}>
            {items.map((a) => (
              <li key={a.id}
                style={{ border: "1px solid #e0e0e0", borderRadius: 8, padding: 12, marginBottom: 8, cursor: "pointer" }}
                onClick={() => onSelect(a.id)}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <strong>{a.id}</strong>
                  <span style={{ color: statusColor[a.status], fontWeight: 600 }}>
                    {STATUS_LABEL[a.status]}
                  </span>
                </div>
                <div style={{ fontSize: 13, color: "#666" }}>
                  escrow {a.escrow} · provider {a.provider.slice(0, 10)}…
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {selected && (
        <section style={{ marginTop: 24, border: "1px solid #e0e0e0", borderRadius: 12, padding: 20 }}>
          <h2 style={{ marginTop: 0 }}>{selected.id}</h2>
          <p><strong>SLA:</strong> {selected.sla_text}</p>
          <p><strong>Evidence:</strong>{" "}
            <a href={selected.evidence_url} target="_blank" rel="noreferrer">{selected.evidence_url}</a>
          </p>
          <p style={{ fontSize: 14, color: "#555" }}>
            escrow {selected.escrow} · penalty {Number(selected.penalty_bps) / 100}% ·
            settle after {selected.settle_after}
          </p>
          <p>
            <strong>Status:</strong>{" "}
            <span style={{ color: statusColor[selected.status], fontWeight: 700 }}>
              {STATUS_LABEL[selected.status]}
            </span>
          </p>
          {selected.reason && (
            <blockquote style={{ borderLeft: "3px solid #ccc", margin: 0, paddingLeft: 12, color: "#444" }}>
              AI reason: {selected.reason}
            </blockquote>
          )}
          <div style={{ marginTop: 12 }}>
            <button disabled={loading || selected.settled} onClick={() => onSettle(selected.id)}>
              Settle now (run AI jury)
            </button>
          </div>
          {selected.settled && <p style={{ color: "#57606a", marginTop: 8 }}>This agreement is settled.</p>}
        </section>
      )}

      <footer style={{ marginTop: 40, fontSize: 13, color: "#888" }}>
        Why GenLayer: reading a provider's status page and interpreting whether a
        natural-language SLA (with its carve-outs) was actually met is impossible
        on a traditional chain. The judgement <em>is</em> the enforcement.
      </footer>
    </div>
  );
}
