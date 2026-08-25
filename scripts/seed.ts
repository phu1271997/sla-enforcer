// Seed agreements into a deployed SLA Auto-Enforcer, and settle two of them
// so the live app shows real MET + BREACHED verdicts (Explorer Gate 2).
//
// Usage:
//   DEPLOYER_PRIVATE_KEY=0x<customer>   \
//   PROVIDER_ADDRESS=0x<provider>       \
//   VITE_CONTRACT_ADDRESS=0x<contract>  \
//   npx tsx scripts/seed.ts

import { createClient, createAccount } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { TransactionStatus, type Address } from "genlayer-js/types";

const AGREEMENTS = [
  {
    id: "vercel-uptime-30d",
    slaText:
      "The Vercel platform must maintain at least 99.9% uptime over the last 30 days, excluding announced maintenance windows.",
    evidenceUrl: "https://www.vercel-status.com/",
    penaltyBps: 3000,
    settleAfter: 0,
    escrow: 1_000_000n,
    settle: "MET" as const,
  },
  {
    id: "impossible-999999-sla",
    slaText:
      "The provider must guarantee 99.9999% uptime over the last 30 days with zero incidents, or the SLA is breached.",
    evidenceUrl: "https://www.githubstatus.com/",
    penaltyBps: 5000,
    settleAfter: 0,
    escrow: 1_000_000n,
    settle: "BREACHED" as const,
  },
  {
    id: "cloudflare-uptime-30d",
    slaText:
      "Cloudflare's global network must sustain 99.99% uptime over the last 30 days.",
    evidenceUrl: "https://www.cloudflarestatus.com/",
    penaltyBps: 2000,
    settleAfter: 0,
    escrow: 1_000_000n,
    settle: null,
  },
];

async function main() {
  let pk = (process.env.DEPLOYER_PRIVATE_KEY || "").trim();
  const providerAddr = (process.env.PROVIDER_ADDRESS || "").trim() as Address;
  const address = (process.env.VITE_CONTRACT_ADDRESS || "").trim() as Address;
  if (!pk || !providerAddr || !address) {
    throw new Error(
      "Set DEPLOYER_PRIVATE_KEY (customer), PROVIDER_ADDRESS, and VITE_CONTRACT_ADDRESS"
    );
  }
  if (!pk.startsWith("0x")) pk = "0x" + pk;

  const account = createAccount(pk as `0x${string}`);
  const client = createClient({ chain: studionet, account });

  console.log("Customer:", account.address);
  console.log("Provider:", providerAddr);
  console.log("Contract:", address);
  console.log("");

  for (const a of AGREEMENTS) {
    console.log(`→ create_agreement ${a.id} (escrow ${a.escrow.toString()} wei)`);
    const tx = await client.writeContract({
      address,
      functionName: "create_agreement",
      args: [a.id, providerAddr, a.slaText, a.evidenceUrl, a.penaltyBps, a.settleAfter],
      value: a.escrow,
    });
    await client.waitForTransactionReceipt({
      hash: tx as any,
      status: TransactionStatus.FINALIZED,
      retries: 300,
      interval: 3000,
    } as any);
    console.log(`   ✓ finalized ${tx}`);
  }

  for (const a of AGREEMENTS) {
    if (!a.settle) continue;
    console.log(`→ settle ${a.id} (expected ~${a.settle})`);
    const tx = await client.writeContract({
      address,
      functionName: "settle",
      args: [a.id],
      value: 0n,
    });
    await client.waitForTransactionReceipt({
      hash: tx as any,
      status: TransactionStatus.FINALIZED,
      retries: 400,
      interval: 3000,
    } as any);
    console.log(`   ✓ finalized ${tx}`);
  }

  const listed = await client.readContract({
    address,
    functionName: "list_agreements",
    args: [],
  });
  console.log("\n=== list_agreements ===\n" + listed);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
