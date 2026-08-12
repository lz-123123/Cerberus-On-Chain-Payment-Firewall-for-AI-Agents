import { createPublicClient, http, keccak256, stringToBytes, type Address, type Chain } from 'viem';
import { baseSepolia, hardhat } from 'viem/chains';
import { agentRegistryAbi, policyAbi, usdToUsdcUnits } from './abis.js';
import { getStore } from '../store.js';

export interface ChainConfig {
  enabled: boolean;
  rpcUrl: string;
  chainId: number;
  policyAddress?: Address;
  gatewayAddress?: Address;
  registryAddress?: Address;
  usdcAddress?: Address;
}

export function getChainConfigFromEnv(
  env: Record<string, string | undefined> = process.env as Record<string, string | undefined>,
): ChainConfig {
  const enabled =
    env.ONCHAIN_ENABLED === 'true' ||
    env.NEXT_PUBLIC_ONCHAIN_ENABLED === 'true';

  return {
    enabled: enabled && Boolean(env.POLICY_ADDRESS ?? env.NEXT_PUBLIC_POLICY_ADDRESS),
    rpcUrl: env.RPC_URL ?? env.NEXT_PUBLIC_RPC_URL ?? 'https://sepolia.base.org',
    chainId: Number(env.CHAIN_ID ?? env.NEXT_PUBLIC_CHAIN_ID ?? 84532),
    policyAddress: (env.POLICY_ADDRESS ?? env.NEXT_PUBLIC_POLICY_ADDRESS) as Address | undefined,
    gatewayAddress: (env.GATEWAY_ADDRESS ?? env.NEXT_PUBLIC_GATEWAY_ADDRESS) as Address | undefined,
    registryAddress: (env.REGISTRY_ADDRESS ?? env.NEXT_PUBLIC_REGISTRY_ADDRESS) as Address | undefined,
    usdcAddress: (env.MOCK_USDC_ADDRESS ?? env.NEXT_PUBLIC_MOCK_USDC_ADDRESS) as Address | undefined,
  };
}

let publicClient: ReturnType<typeof createPublicClient> | null = null;
let cachedConfig: ChainConfig | null = null;

export function getPublicClient(config?: ChainConfig) {
  const cfg = config ?? getChainConfigFromEnv();
  if (!publicClient || cachedConfig?.rpcUrl !== cfg.rpcUrl || cachedConfig?.chainId !== cfg.chainId) {
    const base = cfg.chainId === 31337 ? hardhat : baseSepolia;
    const chain: Chain = {
      ...base,
      id: cfg.chainId,
      rpcUrls: { default: { http: [cfg.rpcUrl] } },
    };
    publicClient = createPublicClient({ chain, transport: http(cfg.rpcUrl) });
    cachedConfig = cfg;
  }
  return publicClient;
}

export function isOnChainEnabled(config?: ChainConfig): boolean {
  const cfg = config ?? getChainConfigFromEnv();
  return cfg.enabled && Boolean(cfg.policyAddress);
}

export async function validateOnChainPolicyAsync(
  to: string,
  amountUsd: number,
  config?: ChainConfig,
): Promise<{ valid: boolean; reason?: string; mode: 'on-chain' | 'simulated' }> {
  const cfg = config ?? getChainConfigFromEnv();

  if (!isOnChainEnabled(cfg) || !cfg.policyAddress) {
    return validateOnChainPolicySimulated(to, amountUsd);
  }

  try {
    const client = getPublicClient(cfg);
    const amount = usdToUsdcUnits(amountUsd);
    const recipient = to as Address;

    const [ok, reason] = await client.readContract({
      address: cfg.policyAddress,
      abi: policyAbi,
      functionName: 'validateWithReason',
      args: [recipient, amount],
    });

    if (!ok) {
      return { valid: false, reason: reason || 'On-chain Policy revert', mode: 'on-chain' };
    }
    return { valid: true, mode: 'on-chain' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'RPC call failed';
    return {
      valid: false,
      reason: `On-chain Policy call failed: ${message}`,
      mode: 'on-chain',
    };
  }
}

function validateOnChainPolicySimulated(
  to: string,
  amountUsd: number,
): { valid: boolean; reason?: string; mode: 'simulated' } {
  const policy = getStore().getPolicy();
  const whitelist = policy.whitelist.map((a) => a.toLowerCase());
  const normalized = to.toLowerCase();

  if (!whitelist.includes(normalized)) {
    return {
      valid: false,
      reason: 'On-chain Policy revert: recipient not on whitelist',
      mode: 'simulated',
    };
  }
  if (amountUsd <= 0 || amountUsd > policy.maxPerTransaction) {
    return {
      valid: false,
      reason: 'On-chain Policy revert: exceeds maxPerTransaction',
      mode: 'simulated',
    };
  }
  return { valid: true, mode: 'simulated' };
}

export async function isAgentRegisteredOnChain(
  agentId: string,
  config?: ChainConfig,
): Promise<boolean | null> {
  const cfg = config ?? getChainConfigFromEnv();
  if (!cfg.enabled || !cfg.registryAddress) return null;

  try {
    const client = getPublicClient(cfg);
    const id = hashAgentId(agentId);
    return await client.readContract({
      address: cfg.registryAddress,
      abi: agentRegistryAbi,
      functionName: 'isRegistered',
      args: [id],
    });
  } catch {
    return null;
  }
}

export function getExplorerTxUrl(chainId: number, txHash: string): string {
  if (chainId === 84532) {
    return `https://sepolia.basescan.org/tx/${txHash}`;
  }
  if (chainId === 31337) {
    return txHash; // local hardhat — no public explorer
  }
  return txHash;
}

/** keccak256 of agent string — matches ethers.id() used in deploy.ts */
export function hashAgentId(agentId: string): `0x${string}` {
  return keccak256(stringToBytes(agentId));
}
