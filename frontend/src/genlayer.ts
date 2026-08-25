// genlayer-js client wrapper — reads/writes go to the deployed SLA Enforcer.
// Signing is done via the connected wallet (MetaMask), never a bundled key.

import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { type Address, TransactionStatus } from "genlayer-js/types";

export const CONTRACT_ADDRESS = ((import.meta as any).env
  .VITE_CONTRACT_ADDRESS || "0x0000000000000000000000000000000000000000") as Address;

export const STUDIONET = studionet;
export const STUDIONET_CHAIN_ID = studionet.id; // 61999
export const STUDIONET_CHAIN_ID_HEX = "0x" + studionet.id.toString(16); // 0xf1ef

// Explorer used on submissions (per Portal spec) — address & tx pages render here.
export const EXPLORER_BASE = "https://explorer-studio.genlayer.com";
export const explorerAddr = (a: string) => `${EXPLORER_BASE}/address/${a}`;
export const explorerTx = (h: string) => `${EXPLORER_BASE}/tx/${h}`;

export const STATUS = {
  ACTIVE: 0,
  MET: 1,
  BREACHED: 2,
  UNCLEAR: 3,
} as const;

export const STATUS_LABEL: Record<number, string> = {
  0: "Active",
  1: "SLA met",
  2: "Breached",
  3: "Unclear",
};

export const STATUS_COLOR: Record<number, string> = {
  0: "#3b82f6",
  1: "#10b981",
  2: "#ef4444",
  3: "#f59e0b",
};

// -------- read-only client (no wallet needed for views) ----------------------

export function getReadClient() {
  return createClient({ chain: STUDIONET });
}

// -------- write client, backed by window.ethereum ----------------------------

function getEthereum(): any {
  const eth = (globalThis as any).ethereum;
  if (!eth) throw new Error("No wallet detected. Install MetaMask to continue.");
  return eth;
}

export function hasWallet(): boolean {
  return !!(globalThis as any).ethereum;
}

export async function switchToStudionet(): Promise<void> {
  const eth = getEthereum();
  try {
    await eth.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: STUDIONET_CHAIN_ID_HEX }],
    });
  } catch (err: any) {
    // 4902 = chain not added; -32603 = internal RPC error, some wallets use this too
    if (err?.code === 4902 || err?.code === -32603) {
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: STUDIONET_CHAIN_ID_HEX,
            chainName: "Genlayer Studio Network",
            nativeCurrency: { name: "GEN Token", symbol: "GEN", decimals: 18 },
            rpcUrls: ["https://studio.genlayer.com/api"],
            blockExplorerUrls: [EXPLORER_BASE],
          },
        ],
      });
      // After add, some wallets still need an explicit switch.
      await eth.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: STUDIONET_CHAIN_ID_HEX }],
      });
    } else {
      throw err;
    }
  }
}

export async function connectWallet(): Promise<Address> {
  const eth = getEthereum();
  const accounts: string[] = await eth.request({ method: "eth_requestAccounts" });
  if (!accounts?.length) throw new Error("Wallet did not return an account");
  await switchToStudionet();
  return accounts[0] as Address;
}

export async function getConnectedAccount(): Promise<Address | null> {
  if (!hasWallet()) return null;
  const eth = getEthereum();
  const accounts: string[] = await eth.request({ method: "eth_accounts" });
  return (accounts?.[0] ?? null) as Address | null;
}

export async function getCurrentChainIdHex(): Promise<string | null> {
  if (!hasWallet()) return null;
  const eth = getEthereum();
  return (await eth.request({ method: "eth_chainId" })) as string;
}

function getWriteClient(account: Address) {
  return createClient({
    chain: STUDIONET,
    account,
    provider: getEthereum(),
  });
}

// -------- domain calls --------------------------------------------------------

export interface AgreementSummary {
  id: string;
  customer: string;
  provider: string;
  escrow: string;
  penalty_bps: string;
  status: number;
  settled: boolean;
  sla_preview: string;
}

export interface AgreementDetail extends AgreementSummary {
  sla_text: string;
  evidence_url: string;
  settle_after: string;
  reason: string;
  created_at: string;
}

export interface Stats {
  total: number;
  counts: { active: number; met: number; breached: number; unclear: number };
  active_escrow: string;
}

export async function listAgreements(): Promise<AgreementSummary[]> {
  const raw = await getReadClient().readContract({
    address: CONTRACT_ADDRESS,
    functionName: "list_agreements",
    args: [],
  });
  return JSON.parse(raw as string);
}

export async function getAgreement(id: string): Promise<AgreementDetail> {
  const raw = await getReadClient().readContract({
    address: CONTRACT_ADDRESS,
    functionName: "get_agreement",
    args: [id],
  });
  return JSON.parse(raw as string);
}

export async function getStats(): Promise<Stats> {
  const raw = await getReadClient().readContract({
    address: CONTRACT_ADDRESS,
    functionName: "stats",
    args: [],
  });
  return JSON.parse(raw as string);
}

export async function getBalance(account: Address): Promise<bigint> {
  const client = getReadClient();
  // viem-style getBalance is on the underlying client
  const bal = await (client as any).getBalance({ address: account });
  return BigInt(bal);
}

export async function createAgreement(
  account: Address,
  params: {
    id: string;
    provider: string;
    slaText: string;
    evidenceUrl: string;
    penaltyBps: number;
    settleAfter: number;
    escrow: bigint;
  }
): Promise<string> {
  const client = getWriteClient(account);
  const tx = await client.writeContract({
    address: CONTRACT_ADDRESS,
    functionName: "create_agreement",
    args: [
      params.id,
      params.provider,
      params.slaText,
      params.evidenceUrl,
      params.penaltyBps,
      params.settleAfter,
    ],
    value: params.escrow,
  });
  await client.waitForTransactionReceipt({
    hash: tx as any,
    status: TransactionStatus.FINALIZED,
    retries: 200,
    interval: 3000,
  } as any);
  return tx as string;
}

export async function settle(account: Address, id: string): Promise<string> {
  const client = getWriteClient(account);
  const tx = await client.writeContract({
    address: CONTRACT_ADDRESS,
    functionName: "settle",
    args: [id],
    value: 0n,
  });
  await client.waitForTransactionReceipt({
    hash: tx as any,
    status: TransactionStatus.FINALIZED,
    retries: 200,
    interval: 3000,
  } as any);
  return tx as string;
}

// Convenience: sample SLA + real public status pages to seed users with.
export const SAMPLE_SLAS = [
  {
    id: "vercel-uptime-30d",
    slaText:
      "The Vercel platform must maintain at least 99.9% uptime over the last 30 days, excluding announced maintenance windows.",
    evidenceUrl: "https://www.vercel-status.com/",
    penaltyBps: 3000,
  },
  {
    id: "github-uptime-30d",
    slaText:
      "GitHub Actions must report at least 99.9% availability over the last 30 days.",
    evidenceUrl: "https://www.githubstatus.com/",
    penaltyBps: 5000,
  },
  {
    id: "cloudflare-uptime-30d",
    slaText:
      "Cloudflare's global network must sustain 99.99% uptime over the last 30 days.",
    evidenceUrl: "https://www.cloudflarestatus.com/",
    penaltyBps: 2000,
  },
];
