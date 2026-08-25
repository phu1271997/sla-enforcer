import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CONTRACT_ADDRESS,
  SAMPLE_SLAS,
  STATUS_COLOR,
  STATUS_LABEL,
  STUDIONET_CHAIN_ID_HEX,
  connectWallet,
  createAgreement,
  explorerAddr,
  explorerTx,
  getAgreement,
  getBalance,
  getConnectedAccount,
  getCurrentChainIdHex,
  getStats,
  hasWallet,
  listAgreements,
  settle,
  switchToStudionet,
  type AgreementDetail,
  type AgreementSummary,
  type Stats,
} from "./genlayer";

type ToastKind = "info" | "ok" | "err" | "warn";
interface Toast {
  kind: ToastKind;
  msg: string;
  href?: string;
  hrefLabel?: string;
}

const short = (a?: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—");
const fmtGen = (wei?: string | bigint) => {
  if (wei === undefined) return "—";
  const n = typeof wei === "bigint" ? wei : BigInt(wei);
  return n.toLocaleString();
};

export default function App() {
  const [items, setItems] = useState<AgreementSummary[]>([]);
  const [selected, setSelected] = useState<AgreementDetail | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<string | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [contractOk, setContractOk] = useState<boolean | null>(null);

  const wrongChain = chainId !== null && chainId.toLowerCase() !== STUDIONET_CHAIN_ID_HEX;

  const [form, setForm] = useState({
    id: "",
    provider: "",
    slaText: "",
    evidenceUrl: "",
    penaltyBps: "3000",
    settleAfter: "0",
    escrow: "100000000000000",
  });

  // ── refresh data ────────────────────────────────────────────────────────
  const refresh = useCallback(async () => {
    try {
      const [ls, st] = await Promise.all([listAgreements(), getStats()]);
      setItems(ls);
      setStats(st);
      setContractOk(true);
    } catch (e) {
      setContractOk(false);
      setItems([]);
      setStats(null);
    }
  }, []);

  const refreshWallet = useCallback(async () => {
    if (!hasWallet()) return;
    try {
      const [acc, cid] = await Promise.all([getConnectedAccount(), getCurrentChainIdHex()]);
      setAccount(acc);
      setChainId(cid);
      if (acc) {
        try {
          setBalance(await getBalance(acc as any));
        } catch {
          setBalance(null);
        }
      } else {
        setBalance(null);
      }
    } catch {
      // wallet may just be locked; ignore
    }
  }, []);

  useEffect(() => {
    refresh();
    refreshWallet();
    if (hasWallet()) {
      const eth = (globalThis as any).ethereum;
      const onAcc = () => refreshWallet();
      const onChain = () => refreshWallet();
      eth.on?.("accountsChanged", onAcc);
      eth.on?.("chainChanged", onChain);
      return () => {
        eth.removeListener?.("accountsChanged", onAcc);
        eth.removeListener?.("chainChanged", onChain);
      };
    }
  }, [refresh, refreshWallet]);

  // ── actions ─────────────────────────────────────────────────────────────
  async function onConnect() {
    setLoading("Connecting wallet…");
    setToast(null);
    try {
      const acc = await connectWallet();
      setAccount(acc);
      await refreshWallet();
      setToast({ kind: "ok", msg: `Connected as ${short(acc)}` });
    } catch (e: any) {
      setToast({ kind: "err", msg: e?.message ?? String(e) });
    } finally {
      setLoading(null);
    }
  }

  async function onSwitchChain() {
    setLoading("Switching network to studionet…");
    try {
      await switchToStudionet();
      await refreshWallet();
      setToast({ kind: "ok", msg: "Switched to Genlayer Studio Network" });
    } catch (e: any) {
      setToast({ kind: "err", msg: e?.message ?? String(e) });
    } finally {
      setLoading(null);
    }
  }

  async function onCreate() {
    if (!account) {
      setToast({ kind: "warn", msg: "Connect a wallet first." });
      return;
    }
    if (wrongChain) {
      setToast({ kind: "warn", msg: "Switch to studionet before signing." });
      return;
    }
    setLoading("Creating agreement + locking escrow on-chain…");
    setToast(null);
    try {
      const tx = await createAgreement(account as any, {
        id: form.id.trim(),
        provider: form.provider.trim(),
        slaText: form.slaText.trim(),
        evidenceUrl: form.evidenceUrl.trim(),
        penaltyBps: parseInt(form.penaltyBps || "0", 10),
        settleAfter: parseInt(form.settleAfter || "0", 10),
        escrow: BigInt(form.escrow || "0"),
      });
      setToast({
        kind: "ok",
        msg: `Agreement ${form.id} created`,
        href: explorerTx(tx),
        hrefLabel: "View tx on Explorer",
      });
      setForm({ ...form, id: "", provider: "", slaText: "", evidenceUrl: "" });
      await Promise.all([refresh(), refreshWallet()]);
    } catch (e: any) {
      setToast({ kind: "err", msg: `Create failed: ${e?.message ?? String(e)}` });
    } finally {
      setLoading(null);
    }
  }

  async function onSettle(id: string) {
    if (!account) {
      setToast({ kind: "warn", msg: "Connect a wallet first." });
      return;
    }
    if (wrongChain) {
      setToast({ kind: "warn", msg: "Switch to studionet before signing." });
      return;
    }
    setLoading(
      "Running the AI jury on-chain — validators fetch the evidence URL, an LLM renders a verdict, and consensus decides. Can take 30–90s."
    );
    setToast(null);
    try {
      const tx = await settle(account as any, id);
      const detail = await getAgreement(id);
      setSelected(detail);
      setToast({
        kind: detail.status === 1 ? "ok" : detail.status === 2 ? "err" : "warn",
        msg: `Verdict: ${STATUS_LABEL[detail.status]} — ${detail.reason || "(no reason)"}`,
        href: explorerTx(tx),
        hrefLabel: "View tx on Explorer",
      });
      await Promise.all([refresh(), refreshWallet()]);
    } catch (e: any) {
      setToast({ kind: "err", msg: `Settle failed: ${e?.message ?? String(e)}` });
    } finally {
      setLoading(null);
    }
  }

  async function onSelect(id: string) {
    try {
      setSelected(await getAgreement(id));
    } catch (e: any) {
      setToast({ kind: "err", msg: e?.message ?? String(e) });
    }
  }

  function applyPreset(idx: number) {
    const p = SAMPLE_SLAS[idx];
    if (!p) return;
    setForm({
      ...form,
      id: `${p.id}-${Math.floor(Date.now() / 1000)}`,
      slaText: p.slaText,
      evidenceUrl: p.evidenceUrl,
      penaltyBps: String(p.penaltyBps),
    });
  }

  // ── derived ─────────────────────────────────────────────────────────────
  const balanceLabel = useMemo(() => {
    if (balance === null) return "—";
    return `${balance.toString()} wei`;
  }, [balance]);

  const contractDeployed = CONTRACT_ADDRESS !== "0x0000000000000000000000000000000000000000";

  // ── render ──────────────────────────────────────────────────────────────
  return (
    <div className="container">
      <div className="topbar">
        <div className="brand">
          <div className="brand-mark">SLA</div>
          <div>
            <div className="brand-title">SLA Auto-Enforcer</div>
            <div className="brand-sub">Self-enforcing service-level agreements on GenLayer</div>
          </div>
        </div>
        <div className="wallet">
          {!hasWallet() ? (
            <span className="wallet-pill err">No wallet detected — install MetaMask</span>
          ) : !account ? (
            <button className="btn small" onClick={onConnect} disabled={!!loading}>
              Connect wallet
            </button>
          ) : (
            <>
              <span className={"wallet-pill " + (wrongChain ? "warn" : "ok")}>
                {wrongChain ? "Wrong network" : "studionet"}
              </span>
              {wrongChain && (
                <button className="btn small ghost" onClick={onSwitchChain}>
                  Switch
                </button>
              )}
              <span className="wallet-pill">{short(account)}</span>
              <span className="wallet-pill mono" title="Native GEN balance in wei">
                {balanceLabel}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="hero">
        <h1>Lock funds against an SLA. Let the AI jury settle it.</h1>
        <p>
          A customer and a provider escrow funds against a service-level agreement written in
          plain language. At settlement, the contract reads the provider's public status page
          on-chain via <code>gl.nondet.web.render</code>, and a decentralized AI jury renders a
          verdict on <code>gl.nondet.exec_prompt</code>. The escrow releases automatically —
          full amount to the provider if the SLA was met, a penalty share to the customer on
          breach, full refund if evidence is inconclusive. No lawyers, no manual reconciliation.
        </p>
      </div>

      {toast && (
        <div className={"toast " + toast.kind}>
          <span>
            {toast.msg}
            {toast.href && (
              <>
                {" "}
                ·{" "}
                <a href={toast.href} target="_blank" rel="noreferrer">
                  {toast.hrefLabel ?? "Open"}
                </a>
              </>
            )}
          </span>
        </div>
      )}

      {loading && (
        <div className="toast info">
          <span className="spinner" />
          <span>{loading}</span>
        </div>
      )}

      {!contractDeployed && (
        <div className="toast err">
          <span>
            Contract address not set. This is a build config issue — set{" "}
            <code>VITE_CONTRACT_ADDRESS</code> in Vercel and redeploy.
          </span>
        </div>
      )}

      {contractDeployed && contractOk === false && (
        <div className="toast err">
          <span>
            Cannot read from contract at <span className="mono">{short(CONTRACT_ADDRESS)}</span>.
            The contract may have been reset. Redeploy and update the address.
          </span>
        </div>
      )}

      {/* stats */}
      <div className="stats">
        <div className="stat">
          <div className="stat-label">Agreements</div>
          <div className="stat-value">{stats?.total ?? "—"}</div>
        </div>
        <div className="stat">
          <div className="stat-label">SLA met</div>
          <div className="stat-value ok">{stats?.counts.met ?? "—"}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Breached</div>
          <div className="stat-value err">{stats?.counts.breached ?? "—"}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Active escrow (wei)</div>
          <div className="stat-value" title="Sum of escrow across active agreements">
            {stats ? fmtGen(stats.active_escrow) : "—"}
          </div>
        </div>
      </div>

      <div className="grid">
        {/* create panel */}
        <section className="panel">
          <h2>Create an agreement</h2>

          <div className="help" style={{ marginBottom: 12 }}>
            <strong>Prerequisite:</strong> a wallet on studionet with GEN. On Genlayer Studio,
            open <em>Accounts</em> and transfer GEN to your MetaMask address before signing.
            Explorer:{" "}
            <a href={explorerAddr(CONTRACT_ADDRESS)} target="_blank" rel="noreferrer">
              contract
            </a>
            .
          </div>

          <h3>Try a preset</h3>
          <div className="chips">
            {SAMPLE_SLAS.map((p, i) => (
              <span className="chip" key={p.id} onClick={() => applyPreset(i)}>
                {p.id}
              </span>
            ))}
          </div>

          <div className="form" style={{ marginTop: 8 }}>
            <label>Agreement id</label>
            <input
              placeholder="e.g. initech-june-uptime"
              value={form.id}
              onChange={(e) => setForm({ ...form, id: e.target.value })}
            />

            <label>Provider address (paid on MET; keeps remainder on BREACHED)</label>
            <input
              placeholder="0x…"
              value={form.provider}
              onChange={(e) => setForm({ ...form, provider: e.target.value })}
            />

            <label>SLA in plain language</label>
            <textarea
              rows={3}
              placeholder="Uptime ≥ 99.9% for the last 30 days, excluding announced maintenance."
              value={form.slaText}
              onChange={(e) => setForm({ ...form, slaText: e.target.value })}
            />

            <label>Public evidence URL (status page / uptime report)</label>
            <input
              placeholder="https://…"
              value={form.evidenceUrl}
              onChange={(e) => setForm({ ...form, evidenceUrl: e.target.value })}
            />

            <div className="form-row">
              <div>
                <label>Penalty to customer on breach (bps 0–10000)</label>
                <input
                  value={form.penaltyBps}
                  onChange={(e) => setForm({ ...form, penaltyBps: e.target.value })}
                />
              </div>
              <div>
                <label>Settle after (unix seconds; 0 = anytime)</label>
                <input
                  value={form.settleAfter}
                  onChange={(e) => setForm({ ...form, settleAfter: e.target.value })}
                />
              </div>
            </div>

            <label>Escrow amount (wei)</label>
            <input
              value={form.escrow}
              onChange={(e) => setForm({ ...form, escrow: e.target.value })}
            />

            <button
              className="btn"
              disabled={!!loading || !account || wrongChain}
              onClick={onCreate}
              title={!account ? "Connect wallet first" : wrongChain ? "Switch to studionet" : ""}
            >
              Fund &amp; create agreement
            </button>
          </div>
        </section>

        {/* list panel */}
        <section className="panel">
          <h2>Agreements ({items.length})</h2>
          {items.length === 0 ? (
            <div className="help">
              No agreements yet. Create one with the form on the left, or fund a wallet on
              studionet and settle an existing agreement to see the AI jury run.
            </div>
          ) : (
            <ul className="list">
              {items.map((a) => (
                <li
                  key={a.id}
                  className={"list-item " + (selected?.id === a.id ? "selected" : "")}
                  onClick={() => onSelect(a.id)}
                >
                  <div className="list-head">
                    <div className="list-title">{a.id}</div>
                    <span
                      className="badge"
                      style={{
                        background: STATUS_COLOR[a.status] + "22",
                        color: STATUS_COLOR[a.status],
                      }}
                    >
                      {STATUS_LABEL[a.status]}
                    </span>
                  </div>
                  <div className="list-sub">
                    escrow <span className="mono">{fmtGen(a.escrow)}</span> · provider{" "}
                    <span className="mono">{short(a.provider)}</span>
                    {a.settled ? " · settled" : ""}
                  </div>
                  {a.sla_preview && (
                    <div className="list-sub" style={{ marginTop: 4, fontStyle: "italic" }}>
                      "{a.sla_preview}"
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* detail */}
      {selected && (
        <section className="panel detail">
          <h2>{selected.id}</h2>
          <dl className="kv">
            <dt>Status</dt>
            <dd>
              <span
                className="badge"
                style={{
                  background: STATUS_COLOR[selected.status] + "22",
                  color: STATUS_COLOR[selected.status],
                }}
              >
                {STATUS_LABEL[selected.status]}
              </span>
            </dd>
            <dt>SLA</dt>
            <dd>{selected.sla_text}</dd>
            <dt>Evidence URL</dt>
            <dd>
              <a href={selected.evidence_url} target="_blank" rel="noreferrer">
                {selected.evidence_url}
              </a>
            </dd>
            <dt>Customer</dt>
            <dd className="mono">{selected.customer}</dd>
            <dt>Provider</dt>
            <dd className="mono">{selected.provider}</dd>
            <dt>Escrow</dt>
            <dd className="mono">{fmtGen(selected.escrow)} wei</dd>
            <dt>Penalty on breach</dt>
            <dd>{Number(selected.penalty_bps) / 100}%</dd>
            <dt>Settle after</dt>
            <dd>{selected.settle_after === "0" ? "anytime" : selected.settle_after}</dd>
          </dl>

          {selected.reason && (
            <blockquote className="reason">
              <strong>AI verdict reason:</strong> {selected.reason}
            </blockquote>
          )}

          <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
            <button
              className="btn"
              disabled={!!loading || selected.settled || !account || wrongChain}
              onClick={() => onSettle(selected.id)}
              title={
                selected.settled
                  ? "Already settled"
                  : !account
                  ? "Connect wallet"
                  : wrongChain
                  ? "Switch to studionet"
                  : ""
              }
            >
              {selected.settled ? "Already settled" : "Settle now (run AI jury)"}
            </button>
            <a
              className="btn ghost small"
              href={explorerAddr(CONTRACT_ADDRESS)}
              target="_blank"
              rel="noreferrer"
              style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}
            >
              View contract on Explorer
            </a>
          </div>
        </section>
      )}

      <div className="footer">
        <p>
          <strong>Why GenLayer?</strong> Reading a provider's status page and deciding whether a
          natural-language SLA — with its carve-outs — was actually met is impossible on
          Solidity. GenLayer validators run the fetch and the LLM at the consensus layer and
          reach agreement on the meaning of the verdict, not just its JSON shape.
        </p>
        <p className="muted">
          Contract: <a href={explorerAddr(CONTRACT_ADDRESS)} target="_blank" rel="noreferrer" className="mono">{CONTRACT_ADDRESS}</a>{" "}
          · Network: <span className="mono">studionet (chainId 61999)</span>{" "}
          · <a href="https://github.com/phu1271997/sla-enforcer" target="_blank" rel="noreferrer">GitHub</a>
        </p>
      </div>
    </div>
  );
}
