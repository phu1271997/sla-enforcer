// scripts/seed.ts — seed sample agreements so the dApp isn't empty in a demo.
//
// Usage:
//   DEPLOYER_PRIVATE_KEY=0x... VITE_CONTRACT_ADDRESS=0x... npx tsx scripts/seed.ts

import { createClient, createAccount } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import type { Address } from "genlayer-js/types";

// Demo provider addresses (placeholders — replace with real testnet addresses).
const PROVIDER = "0x1111111111111111111111111111111111111111";

const SAMPLES = [
  {
    id: "initech-uptime-june",
    provider: PROVIDER,
    slaText: "API uptime >= 99.9% for June, excluding announced maintenance windows.",
    evidenceUrl: "https://example.org/initech/status",
    penaltyBps: 3000,
    settleAfter: 0,
    escrow: 10000n,
  },
  {
    id: "globex-support-p1",
    provider: PROVIDER,
    slaText: "All P1 support tickets receive a first response within 4 hours.",
    evidenceUrl: "https://example.org/globex/support-metrics",
    penaltyBps: 5000,
    settleAfter: 0,
    escrow: 8000n,
  },
];

async function main() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY as `0x${string}`;
  const address = process.env.VITE_CONTRACT_ADDRESS as Address;
  if (!pk || !address) throw new Error("Set DEPLOYER_PRIVATE_KEY and VITE_CONTRACT_ADDRESS");

  const client = createClient({ chain: studionet, account: createAccount(pk) });

  for (const s of SAMPLES) {
    console.log("Seeding", s.id, "…");
    const tx = await client.writeContract({
      address,
      functionName: "create_agreement",
      args: [s.id, s.provider, s.slaText, s.evidenceUrl, s.penaltyBps, s.settleAfter],
      value: s.escrow,
    });
    await client.waitForTransactionReceipt({ hash: tx, status: "FINALIZED" });
  }
  console.log("✅ Seeded", SAMPLES.length, "agreements");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
