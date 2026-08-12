import { ethers, network } from 'hardhat';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Demo merchant addresses (valid hex) — must match packages/core DEMO_ADDRESSES */
const DEMO_MERCHANTS = [
  '0x1111111111111111111111111111111111111111',
  '0x2222222222222222222222222222222222222222',
];

/** Off-chain store demo user; MetaMask may use a different wallet for pay() */
const DEMO_USER = '0x4444444444444444444444444444444444444444';

async function main() {
  const [deployer, ...rest] = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  const isLocal = chainId === 31337;

  console.log('Network:', network.name, 'chainId:', chainId);
  console.log('Deploying with:', deployer.address);

  const maxPerTx = 50n * 1_000_000n; // $50 USDC (6 decimals)

  const MockUSDC = await ethers.getContractFactory('MockUSDC');
  const usdc = await MockUSDC.deploy();
  await usdc.waitForDeployment();
  const usdcAddress = await usdc.getAddress();
  console.log('MockUSDC:', usdcAddress);

  const Policy = await ethers.getContractFactory('Policy');
  const policy = await Policy.deploy(maxPerTx);
  await policy.waitForDeployment();
  const policyAddress = await policy.getAddress();
  console.log('Policy:', policyAddress);

  const Gateway = await ethers.getContractFactory('PaymentGateway');
  const gateway = await Gateway.deploy(policyAddress, usdcAddress);
  await gateway.waitForDeployment();
  const gatewayAddress = await gateway.getAddress();
  console.log('PaymentGateway:', gatewayAddress);

  const Registry = await ethers.getContractFactory('AgentRegistry');
  const registry = await Registry.deploy();
  await registry.waitForDeployment();
  const registryAddress = await registry.getAddress();
  console.log('AgentRegistry:', registryAddress);

  // Seed demo whitelist on-chain
  for (const merchant of DEMO_MERCHANTS) {
    const tx = await policy.setWhitelist(merchant, true);
    await tx.wait();
    console.log('Whitelisted:', merchant);
  }

  // Mint demo USDC to deployer + local hardhat accounts (for MetaMask import)
  const mintAmount = 10_000n * 1_000_000n;
  const mintTargets = [deployer, ...rest.slice(0, 4)];
  for (const signer of mintTargets) {
    await (await usdc.mint(signer.address, mintAmount)).wait();
    console.log('Minted mUSDC to', signer.address);
  }

  // Register demo agent — ethers.id() === viem keccak256(stringToBytes())
  const agentId = ethers.id('agent-shopping-001');
  await (await registry.registerAgent(agentId, DEMO_USER)).wait();
  console.log('Registered agent-shopping-001 →', agentId);

  const rpcUrl = isLocal
    ? 'http://127.0.0.1:8545'
    : (process.env.RPC_URL ?? 'https://sepolia.base.org');
  const networkLabel = isLocal ? 'localhost' : network.name;

  const addresses = {
    chainId,
    network: networkLabel,
    deployer: deployer.address,
    mockUsdc: usdcAddress,
    policy: policyAddress,
    paymentGateway: gatewayAddress,
    agentRegistry: registryAddress,
    demoMerchants: DEMO_MERCHANTS,
    agentIdHash: agentId,
    maxPerTxUsd: 50,
  };

  const outDir = resolve(__dirname, '../../../apps/demo');
  const envLines = [
    `NEXT_PUBLIC_CHAIN_ID=${chainId}`,
    `NEXT_PUBLIC_RPC_URL=${rpcUrl}`,
    `NEXT_PUBLIC_MOCK_USDC_ADDRESS=${usdcAddress}`,
    `NEXT_PUBLIC_POLICY_ADDRESS=${policyAddress}`,
    `NEXT_PUBLIC_GATEWAY_ADDRESS=${gatewayAddress}`,
    `NEXT_PUBLIC_REGISTRY_ADDRESS=${registryAddress}`,
    `NEXT_PUBLIC_ONCHAIN_ENABLED=true`,
  ];

  writeFileSync(resolve(outDir, '.env.local'), envLines.join('\n') + '\n');
  writeFileSync(
    resolve(outDir, 'public/deployed-addresses.json'),
    JSON.stringify(addresses, null, 2),
  );

  console.log('\n✅ Wrote apps/demo/.env.local and public/deployed-addresses.json');
  console.log(JSON.stringify(addresses, null, 2));
  if (isLocal) {
    console.log('\nLocal tip: import Hardhat Account #0 into MetaMask');
    console.log('PK: 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80');
    console.log('Network: Localhost 8545 · chainId 31337 · RPC http://127.0.0.1:8545');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
