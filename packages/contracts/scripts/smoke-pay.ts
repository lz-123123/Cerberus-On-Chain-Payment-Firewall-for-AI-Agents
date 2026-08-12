/**
 * Smoke test: Policy.validate + approve + PaymentGateway.pay on localhost.
 * Run: npx hardhat run scripts/smoke-pay.ts --network localhost
 */
import { ethers } from 'hardhat';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

async function main() {
  const addresses = JSON.parse(
    readFileSync(resolve(__dirname, '../../../apps/demo/public/deployed-addresses.json'), 'utf8'),
  );

  const [payer] = await ethers.getSigners();
  const usdc = await ethers.getContractAt('MockUSDC', addresses.mockUsdc);
  const policy = await ethers.getContractAt('Policy', addresses.policy);
  const gateway = await ethers.getContractAt('PaymentGateway', addresses.paymentGateway);
  const registry = await ethers.getContractAt('AgentRegistry', addresses.agentRegistry);

  const merchant = '0x1111111111111111111111111111111111111111';
  const amount = 25n * 1_000_000n;
  const agentId = ethers.id('agent-shopping-001');

  console.log('agentId hash:', agentId);
  console.log('registry.isRegistered:', await registry.isRegistered(agentId));

  const [ok, reason] = await policy.validateWithReason(merchant, amount);
  console.log('Policy.validateWithReason:', ok, reason || '(ok)');

  const [badOk, badReason] = await policy.validateWithReason(
    '0x3333333333333333333333333333333333333333',
    amount,
  );
  console.log('Policy unknown recipient:', badOk, badReason);

  await (await usdc.approve(addresses.paymentGateway, amount)).wait();
  const tx = await gateway.pay(agentId, merchant, amount);
  const receipt = await tx.wait();
  console.log('pay() tx:', receipt?.hash);
  console.log('✅ smoke-pay passed');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
