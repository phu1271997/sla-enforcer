// scripts/deploy.ts — deploy the SLA Enforcer contract and print the address.
//
// Usage:
//   export DEPLOYER_PRIVATE_KEY=0x...   # a funded testnet key
//   npx tsx scripts/deploy.ts
//   # copy the printed address into frontend/.env (VITE_CONTRACT_ADDRESS)
//
// For Studio you can also paste contracts/sla_enforcer.py into Run & Debug.

import { readFileSync } from "node:fs";
import { createClient, createAccount } from "genlayer-js";
import { studionet } from "genlayer-js/chains";

const CONTRACT_PATH = new URL("../contracts/sla_enforcer.py", import.meta.url);

async function main() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY as `0x${string}`;
  if (!pk) throw new Error("Set DEPLOYER_PRIVATE_KEY in your environment");

  const client = createClient({ chain: studionet, account: createAccount(pk) });
  const code = readFileSync(CONTRACT_PATH, "utf-8");

  console.log("Deploying SLA Enforcer…");
  const txHash = await client.deployContract({ code, args: [] });
  console.log("Deploy tx:", txHash);

  const receipt = await client.waitForTransactionReceipt({
    hash: txHash,
    status: "FINALIZED",
  });
  const address =
    (receipt as any).contractAddress ?? (receipt as any).data?.contract_address;
  console.log("✅ Deployed at:", address);
  console.log(`VITE_CONTRACT_ADDRESS=${address}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
