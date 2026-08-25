// Deploy the SLA Auto-Enforcer contract to studionet, then print the address.
//
// Usage:
//   export DEPLOYER_PRIVATE_KEY=0x...
//   npx tsx scripts/deploy.ts

import { readFileSync } from "node:fs";
import { createClient, createAccount } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { TransactionStatus } from "genlayer-js/types";

const CONTRACT_PATH = new URL("../contracts/sla_enforcer.py", import.meta.url);

async function main() {
  let pk = (process.env.DEPLOYER_PRIVATE_KEY || "").trim();
  if (!pk) throw new Error("Set DEPLOYER_PRIVATE_KEY in your environment");
  if (!pk.startsWith("0x")) pk = "0x" + pk;

  const account = createAccount(pk as `0x${string}`);
  const client = createClient({ chain: studionet, account });
  const code = readFileSync(CONTRACT_PATH, "utf-8");

  console.log("Deploying SLA Auto-Enforcer as", account.address, "…");
  const txHash = await client.deployContract({ code, args: [] });
  console.log("Deploy tx:", txHash);

  const receipt: any = await client.waitForTransactionReceipt({
    hash: txHash as any,
    status: TransactionStatus.FINALIZED,
    retries: 300,
    interval: 3000,
  } as any);
  const address =
    receipt?.contractAddress ??
    receipt?.data?.contract_address ??
    receipt?.tx_data_decoded?.contract_address;

  console.log("\n=== DEPLOY RESULT ===");
  console.log("Contract:", address);
  console.log("Tx:      ", txHash);
  console.log("Explorer:", `https://explorer-studio.genlayer.com/address/${address}`);
  console.log("");
  console.log(`VITE_CONTRACT_ADDRESS=${address}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
