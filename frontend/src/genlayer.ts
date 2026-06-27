// src/genlayer.ts
// Thin wrapper around genlayer-js for the SLA Auto-Enforcer dApp.
// All reads/writes go to the REAL deployed Intelligent Contract.

import {
  createClient,
  createAccount,
  generatePrivateKey,
} from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { type Address, TransactionStatus } from "genlayer-js/types";

export const CONTRACT_ADDRESS = ((import.meta as any).env
  .VITE_CONTRACT_ADDRESS || "0x0000000000000000000000000000000000000000") as Address;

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

function getAccount() {
  let pk = localStorage.getItem("sla_pk");
  if (!pk) {
    pk = generatePrivateKey();
    localStorage.setItem("sla_pk", pk);
  }
  return createAccount(pk as `0x${string}`);
}

export function getClient() {
  return createClient({ chain: studionet, account: getAccount() });
}

export interface AgreementSummary {
  id: string;
  provider: string;
  escrow: string;
  status: number;
  settled: boolean;
}

export interface AgreementDetail extends AgreementSummary {
  customer: string;
  sla_text: string;
  evidence_url: string;
  penalty_bps: string;
  settle_after: string;
  reason: string;
}

export async function listAgreements(): Promise<AgreementSummary[]> {
  const raw = await getClient().readContract({
    address: CONTRACT_ADDRESS,
    functionName: "list_agreements",
    args: [],
  });
  return JSON.parse(raw as string);
}

export async function getAgreement(id: string): Promise<AgreementDetail> {
  const raw = await getClient().readContract({
    address: CONTRACT_ADDRESS,
    functionName: "get_agreement",
    args: [id],
  });
  return JSON.parse(raw as string);
}

export async function createAgreement(params: {
  id: string;
  provider: string;
  slaText: string;
  evidenceUrl: string;
  penaltyBps: number;
  settleAfter: number;
  escrow: bigint;
}): Promise<string> {
  const client = getClient();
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
  await client.waitForTransactionReceipt({ hash: tx, status: TransactionStatus.FINALIZED });
  return tx;
}

// Trigger settlement. This fires the AI jury: the contract reads the evidence
// URL and validators reach consensus on MET / BREACHED / UNCLEAR. Expect this
// to take longer than a normal tx (consensus + LLM).
export async function settle(id: string): Promise<string> {
  const client = getClient();
  const tx = await client.writeContract({
    address: CONTRACT_ADDRESS,
    functionName: "settle",
    args: [id],
    value: 0n,
  });
  await client.waitForTransactionReceipt({ hash: tx, status: TransactionStatus.FINALIZED });
  return tx;
}
