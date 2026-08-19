import { http, createConfig, injected } from 'wagmi';
import { baseSepolia, hardhat } from 'viem/chains';

const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 84532);
const rpcUrl =
  process.env.NEXT_PUBLIC_RPC_URL ??
  (chainId === 31337 ? 'http://127.0.0.1:8545' : 'https://sepolia.base.org');

const activeChain = chainId === 31337 ? hardhat : baseSepolia;

export const wagmiConfig = createConfig({
  chains: [activeChain],
  connectors: [
    injected({
      shimDisconnect: true,
    }),
  ],
  transports: {
    [activeChain.id]: http(rpcUrl),
  } as Record<typeof baseSepolia.id | typeof hardhat.id, ReturnType<typeof http>>,
  ssr: true,
});

export const POLICY_ADDRESS = process.env
  .NEXT_PUBLIC_POLICY_ADDRESS as `0x${string}` | undefined;

export const GATEWAY_ADDRESS = process.env
  .NEXT_PUBLIC_GATEWAY_ADDRESS as `0x${string}` | undefined;

export const USDC_ADDRESS = process.env
  .NEXT_PUBLIC_MOCK_USDC_ADDRESS as `0x${string}` | undefined;

export const AGENT_REGISTRY_ADDRESS = process.env
  .NEXT_PUBLIC_REGISTRY_ADDRESS as `0x${string}` | undefined;

export const CHAIN_ID = chainId;

export const ONCHAIN_ENABLED =
  process.env.NEXT_PUBLIC_ONCHAIN_ENABLED === 'true' &&
  Boolean(GATEWAY_ADDRESS);
