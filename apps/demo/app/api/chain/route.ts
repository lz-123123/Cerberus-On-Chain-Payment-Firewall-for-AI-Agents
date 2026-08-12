import { NextResponse } from 'next/server';
import { getChainConfigFromEnv, isOnChainEnabled } from '@cerberus/core';

export async function GET() {
  const config = getChainConfigFromEnv();
  return NextResponse.json({
    onChainEnabled: isOnChainEnabled(config),
    chainId: config.chainId,
    rpcUrl: config.rpcUrl,
    contracts: {
      policy: config.policyAddress ?? null,
      gateway: config.gatewayAddress ?? null,
      registry: config.registryAddress ?? null,
      usdc: config.usdcAddress ?? null,
    },
    explorer:
      config.chainId === 84532
        ? 'https://sepolia.basescan.org'
        : config.chainId === 31337
          ? 'local-hardhat'
          : null,
  });
}
