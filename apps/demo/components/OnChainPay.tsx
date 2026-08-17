'use client';

import { useState } from 'react';
import {
  useAccount,
  useConnect,
  useDisconnect,
  useSwitchChain,
  useWriteContract,
  useReadContract,
  useSignMessage,
  useWaitForTransactionReceipt,
} from 'wagmi';
import { CHAIN_ID, GATEWAY_ADDRESS, ONCHAIN_ENABLED, USDC_ADDRESS } from '@/lib/wagmi';
import { hashAgentId, paymentGatewayAbi, mockUsdcAbi, usdToUsdcUnits } from '@cerberus/core/chain';
import { encodePacked, keccak256 } from 'viem';

interface OnChainPayProps {
  agentId: string;
  to: string;
  amountUsd: number;
  enabled: boolean;
}

export function OnChainPay({ agentId, to, amountUsd, enabled }: OnChainPayProps) {
  const { address, isConnected, chainId: walletChainId } = useAccount();
  const { connectAsync, connectors, isPending: isConnecting, error: connectError } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChainAsync, isPending: isSwitching } = useSwitchChain();
  const [phase, setPhase] = useState<'idle' | 'approving' | 'paying' | 'done'>('idle');
  const [localError, setLocalError] = useState<string | null>(null);

  const amount = usdToUsdcUnits(amountUsd);
  const agentBytes = hashAgentId(agentId);
  const isLocal = CHAIN_ID === 31337;
  const explorerBase = isLocal ? null : 'https://sepolia.basescan.org/tx/';
  const networkLabel = isLocal ? 'Local Hardhat' : 'Base Sepolia';
  const wrongNetwork = isConnected && walletChainId !== CHAIN_ID;

  const { writeContractAsync: approveAsync } = useWriteContract();
  const { writeContractAsync: payAsync } = useWriteContract();
  const { signMessageAsync } = useSignMessage();
  const [payHash, setPayHash] = useState<`0x${string}` | undefined>();
  const { data: delegatedNonce } = useReadContract({
    address: GATEWAY_ADDRESS,
    abi: paymentGatewayAbi,
    functionName: 'nonces',
    args: address ? [agentBytes, address] : undefined,
    chainId: CHAIN_ID,
    query: { enabled: Boolean(address && GATEWAY_ADDRESS) },
  });

  const { isLoading: confirmingPay } = useWaitForTransactionReceipt({ hash: payHash });

  if (!ONCHAIN_ENABLED || !enabled || !GATEWAY_ADDRESS || !USDC_ADDRESS) return null;

  const connector =
    connectors.find((c) => c.id === 'metaMask' || c.name.toLowerCase().includes('metamask')) ??
    connectors[0];

  async function handleConnect() {
    setLocalError(null);
    try {
      if (!connector) {
        setLocalError('MetaMask not detected. Install the extension and refresh the page.');
        return;
      }
      await connectAsync({ connector, chainId: CHAIN_ID });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connect failed';
      // Already connected — try switch chain
      if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('connected')) {
        try {
          await switchChainAsync({ chainId: CHAIN_ID });
          return;
        } catch {
          /* fall through */
        }
      }
      setLocalError(msg);
    }
  }

  async function handleSwitchNetwork() {
    setLocalError(null);
    try {
      await switchChainAsync({ chainId: CHAIN_ID });
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : `Please switch MetaMask to ${networkLabel} (chainId ${CHAIN_ID})`,
      );
    }
  }

  async function handlePayOnChain() {
    setLocalError(null);
    try {
      if (wrongNetwork) {
        await switchChainAsync({ chainId: CHAIN_ID });
      }
      setPhase('approving');
      await approveAsync({
        address: USDC_ADDRESS!,
        abi: mockUsdcAbi,
        functionName: 'approve',
        args: [GATEWAY_ADDRESS!, amount],
        chainId: CHAIN_ID,
      });

      setPhase('paying');
      const payer = address!;
      const nonce = delegatedNonce ?? BigInt(0);
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 300);
      const digest = keccak256(encodePacked(
        ['address', 'uint256', 'bytes32', 'address', 'address', 'uint256', 'uint256', 'uint256'],
        [GATEWAY_ADDRESS!, BigInt(CHAIN_ID), agentBytes, payer, to as `0x${string}`, amount, nonce, deadline],
      ));
      const signature = await signMessageAsync({ message: { raw: digest } });
      const hash = await payAsync({
        address: GATEWAY_ADDRESS!,
        abi: paymentGatewayAbi,
        functionName: 'payByDelegate',
        args: [agentBytes, payer, to as `0x${string}`, amount, nonce, deadline, signature],
        chainId: CHAIN_ID,
      });
      setPayHash(hash);
      setPhase('done');
    } catch (err) {
      console.error(err);
      setPhase('idle');
      setLocalError(err instanceof Error ? err.message : 'Transaction failed');
    }
  }

  const errText = localError ?? connectError?.message;

  return (
    <div
      style={{
        marginTop: '1rem',
        padding: '1rem',
        borderRadius: 8,
        border: '1px solid var(--accent)',
        background: 'var(--accent-glow)',
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: '0.5rem', color: 'var(--accent)' }}>
        ⛓️ Execute On-Chain Payment
      </div>
      <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
        Firewall approved — authorize a delegated payment; your wallet remains the payer on {networkLabel}.
      </p>

      {!isConnected ? (
        <button
          onClick={handleConnect}
          disabled={isConnecting}
          style={{
            padding: '0.5rem 1rem',
            borderRadius: 8,
            border: 'none',
            background: 'var(--accent)',
            color: '#fff',
            fontWeight: 600,
            opacity: isConnecting ? 0.6 : 1,
          }}
        >
          {isConnecting ? 'Connecting...' : `Connect Wallet (${networkLabel})`}
        </button>
      ) : wrongNetwork ? (
        <div>
          <p style={{ fontSize: '0.8rem', color: 'var(--yellow)', marginBottom: '0.5rem' }}>
            Connected {address?.slice(0, 6)}...{address?.slice(-4)}, but wrong network
            (current chainId={walletChainId ?? '?'}, need {CHAIN_ID}).
          </p>
          <button
            onClick={handleSwitchNetwork}
            disabled={isSwitching}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: 8,
              border: 'none',
              background: 'var(--accent)',
              color: '#fff',
              fontWeight: 600,
            }}
          >
            {isSwitching ? 'Switching...' : `Switch to ${networkLabel}`}
          </button>
        </div>
      ) : (
        <div style={{ fontSize: '0.85rem' }}>
          <div style={{ marginBottom: '0.5rem', color: 'var(--text-muted)' }}>
            Connected: <span className="mono">{address?.slice(0, 6)}...{address?.slice(-4)}</span>
            <span style={{ marginLeft: '0.5rem' }}>· chain {walletChainId}</span>
            <button
              onClick={() => disconnect()}
              style={{
                marginLeft: '0.5rem',
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                textDecoration: 'underline',
                fontSize: '0.75rem',
              }}
            >
              disconnect
            </button>
          </div>

          {phase === 'done' && payHash ? (
            <div style={{ color: 'var(--green)' }}>
              ✅ Payment executed on-chain!
              {confirmingPay && <span> (confirming...)</span>}
              <br />
              {explorerBase ? (
                <a
                  href={`${explorerBase}${payHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mono"
                  style={{ fontSize: '0.75rem' }}
                >
                  View PaymentAttempt Event on BaseScan →
                </a>
              ) : (
                <span className="mono" style={{ fontSize: '0.75rem' }}>
                  tx: {payHash}
                </span>
              )}
            </div>
          ) : (
            <button
              onClick={handlePayOnChain}
              disabled={phase === 'approving' || phase === 'paying'}
              style={{
                padding: '0.5rem 1rem',
                borderRadius: 8,
                border: 'none',
                background: 'var(--accent)',
                color: '#fff',
                fontWeight: 600,
                opacity: phase !== 'idle' ? 0.6 : 1,
              }}
            >
              {phase === 'approving'
                ? 'Step 1/2: Approving mUSDC...'
                : phase === 'paying'
                  ? 'Step 2/2: PaymentGateway.pay()...'
                : `Authorize & Pay $${amountUsd} via delegate`}
            </button>
          )}
        </div>
      )}

      {errText && (
        <p style={{ marginTop: '0.75rem', fontSize: '0.75rem', color: 'var(--red)', wordBreak: 'break-word' }}>
          ⚠ {errText}
        </p>
      )}
    </div>
  );
}
