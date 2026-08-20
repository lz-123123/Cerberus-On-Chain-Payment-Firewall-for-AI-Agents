'use client';

import { useState } from 'react';
import {
  useAccount,
  useConnect,
  usePublicClient,
  useReadContract,
  useSwitchChain,
  useWaitForTransactionReceipt,
  useWriteContract,
} from 'wagmi';
import { CHAIN_ID, ONCHAIN_ENABLED, POLICY_ADDRESS } from '@/lib/wagmi';
import { DEMO_ADDRESSES, policyAbi } from '@cerberus/core/chain';
import { getAddress, isAddress } from 'viem';

const PROTECTED_RECIPIENTS = new Set([
  DEMO_ADDRESSES.unknown.toLowerCase(),
  DEMO_ADDRESSES.scam.toLowerCase(),
]);

const SEED_RECIPIENTS = new Set([
  DEMO_ADDRESSES.merchant1.toLowerCase(),
  DEMO_ADDRESSES.merchant2.toLowerCase(),
]);

interface AuthorizeMerchantProps {
  whitelist?: string[];
  onAuthorized?: (merchant: `0x${string}`) => void;
  onRevoked?: (merchant: `0x${string}`) => void;
}

export function AuthorizeMerchant({
  whitelist = [],
  onAuthorized,
  onRevoked,
}: AuthorizeMerchantProps) {
  const { address, isConnected, chainId: walletChainId } = useAccount();
  const { connectAsync, connectors, isPending: isConnecting } = useConnect();
  const { switchChainAsync, isPending: isSwitching } = useSwitchChain();
  const { writeContractAsync, isPending: isWriting } = useWriteContract();
  const publicClient = usePublicClient();
  const [merchantInput, setMerchantInput] = useState(DEMO_ADDRESSES.newMerchant);
  const [txHash, setTxHash] = useState<`0x${string}` | undefined>();
  const [localError, setLocalError] = useState<string | null>(null);
  const [busyAddress, setBusyAddress] = useState<string | null>(null);

  const isLocal = CHAIN_ID === 31337;
  const networkLabel = isLocal ? 'Local Hardhat' : 'Base Sepolia';
  const explorerBase = isLocal ? null : 'https://sepolia.basescan.org/tx/';
  const wrongNetwork = isConnected && walletChainId !== CHAIN_ID;

  const merchant = isAddress(merchantInput) ? getAddress(merchantInput) : null;
  const isProtected = merchant ? PROTECTED_RECIPIENTS.has(merchant.toLowerCase()) : false;
  const isSeed = merchant ? SEED_RECIPIENTS.has(merchant.toLowerCase()) : false;

  const { data: owner } = useReadContract({
    address: POLICY_ADDRESS,
    abi: policyAbi,
    functionName: 'owner',
    chainId: CHAIN_ID,
    query: { enabled: Boolean(POLICY_ADDRESS && ONCHAIN_ENABLED) },
  });

  const { data: alreadyWhitelisted, refetch: refetchWhitelist } = useReadContract({
    address: POLICY_ADDRESS,
    abi: policyAbi,
    functionName: 'whitelist',
    args: merchant ? [merchant] : undefined,
    chainId: CHAIN_ID,
    query: { enabled: Boolean(POLICY_ADDRESS && ONCHAIN_ENABLED && merchant) },
  });

  const { isLoading: confirming } = useWaitForTransactionReceipt({
    hash: txHash,
    query: { enabled: Boolean(txHash) },
  });

  if (!ONCHAIN_ENABLED || !POLICY_ADDRESS) {
    return (
      <div className="policy-addresses">
        <div className="section-label">On-chain whitelist</div>
        {whitelist.map((entry) => (
          <div className="address-row" key={entry}>
            <span className="status-dot" />
            <span className="mono">{entry}</span>
            <span className="address-verified">VERIFIED</span>
          </div>
        ))}
      </div>
    );
  }

  const connector =
    connectors.find((c) => c.id === 'metaMask' || c.name.toLowerCase().includes('metamask')) ??
    connectors[0];

  const isOwner =
    Boolean(address && owner) && address.toLowerCase() === (owner as string).toLowerCase();

  const busy = isWriting || confirming;

  async function handleConnect() {
    setLocalError(null);
    try {
      if (!connector) {
        setLocalError('MetaMask not detected.');
        return;
      }
      await connectAsync({ connector, chainId: CHAIN_ID });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Connect failed');
    }
  }

  async function writeWhitelist(target: `0x${string}`, allowed: boolean) {
    if (wrongNetwork) {
      await switchChainAsync({ chainId: CHAIN_ID });
    }
    const hash = await writeContractAsync({
      address: POLICY_ADDRESS!,
      abi: policyAbi,
      functionName: 'setWhitelist',
      args: [target, allowed],
      chainId: CHAIN_ID,
    });
    setTxHash(hash);
    if (publicClient) {
      await publicClient.waitForTransactionReceipt({ hash });
    }
    await refetchWhitelist();
    if (allowed) onAuthorized?.(target);
    else onRevoked?.(target);
  }

  async function handleAuthorize() {
    setLocalError(null);
    if (!merchant) {
      setLocalError('Enter a valid merchant address');
      return;
    }
    if (isProtected) {
      setLocalError(
        'This address is reserved for Scenario 2/3. Authorize 0x5555…5555 so those demos still block.',
      );
      return;
    }
    if (!isOwner) {
      setLocalError('Connect the Policy owner wallet. Agent wallets cannot change the whitelist.');
      return;
    }
    try {
      setBusyAddress(merchant);
      await writeWhitelist(merchant, true);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Whitelist transaction failed');
    } finally {
      setBusyAddress(null);
    }
  }

  async function handleRevoke(target: `0x${string}`) {
    setLocalError(null);
    if (SEED_RECIPIENTS.has(target.toLowerCase())) {
      setLocalError('Seed merchants 0x1111… and 0x2222… stay locked so Scenario 4 still works.');
      return;
    }
    if (!isOwner) {
      setLocalError('Connect the Policy owner wallet. Agent wallets cannot change the whitelist.');
      return;
    }
    try {
      setBusyAddress(target);
      await writeWhitelist(getAddress(target), false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Remove whitelist transaction failed');
    } finally {
      setBusyAddress(null);
    }
  }

  return (
    <>
      <div className="policy-addresses">
        <div className="section-label">On-chain whitelist</div>
        {whitelist.map((entry) => {
          const locked = SEED_RECIPIENTS.has(entry.toLowerCase());
          const rowBusy = busy && busyAddress?.toLowerCase() === entry.toLowerCase();
          return (
            <div className="address-row" key={entry}>
              <span className="status-dot" />
              <span className="mono">{entry}</span>
              <span className="address-verified">{locked ? 'DEMO' : 'VERIFIED'}</span>
              {locked ? (
                <span className="address-locked">locked</span>
              ) : (
                <button
                  type="button"
                  className="address-remove"
                  disabled={busy || !isConnected || wrongNetwork || !isOwner}
                  onClick={() => void handleRevoke(entry as `0x${string}`)}
                >
                  {rowBusy ? 'Removing...' : 'Remove'}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div
        style={{
          marginTop: '1rem',
          padding: '1rem',
          borderRadius: 8,
          border: '1px solid var(--accent)',
          background: 'var(--accent-glow)',
        }}
      >
        <div style={{ fontWeight: 600, marginBottom: '0.35rem', color: 'var(--accent)' }}>
          Manage whitelist (owner only)
        </div>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.75rem', lineHeight: 1.45 }}>
          Calls Policy.setWhitelist on {networkLabel}. Removing a merchant writes{' '}
          <span className="mono">allowed = false</span> on-chain. Seed merchants stay locked for Scenario 4.
        </p>

        <label style={{ display: 'block', marginBottom: '0.75rem' }}>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>
            merchant address
          </span>
          <input
            value={merchantInput}
            onChange={(e) => {
              setMerchantInput(e.target.value);
              setTxHash(undefined);
              setLocalError(null);
            }}
            className="mono"
            style={{
              width: '100%',
              padding: '0.5rem 0.75rem',
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--bg)',
              color: 'var(--text)',
              fontSize: '0.78rem',
            }}
          />
        </label>

        {owner && (
          <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.65rem' }} className="mono">
            Policy owner: {(owner as string).slice(0, 6)}…{(owner as string).slice(-4)}
            {isConnected && (
              <>
                {' '}
                · connected {isOwner ? 'is owner' : 'is not owner'}
              </>
            )}
          </p>
        )}

        {!isConnected ? (
          <button
            onClick={() => void handleConnect()}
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
            {isConnecting ? 'Connecting...' : `Connect Owner Wallet (${networkLabel})`}
          </button>
        ) : wrongNetwork ? (
          <button
            onClick={() => void switchChainAsync({ chainId: CHAIN_ID })}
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
        ) : alreadyWhitelisted ? (
          <div>
            <p style={{ fontSize: '0.82rem', color: 'var(--green)', marginBottom: isSeed ? 0 : '0.65rem' }}>
              Already on the on-chain whitelist.
              {isSeed ? ' This seed merchant is locked for Scenario 4.' : ''}
            </p>
            {!isSeed && (
              <button
                onClick={() => merchant && void handleRevoke(merchant)}
                disabled={busy || !isOwner || !merchant}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: 8,
                  border: '1px solid var(--red)',
                  background: 'transparent',
                  color: 'var(--red)',
                  fontWeight: 600,
                  opacity: busy || !isOwner ? 0.6 : 1,
                }}
              >
                {busy && busyAddress?.toLowerCase() === merchant?.toLowerCase()
                  ? 'Removing...'
                  : 'Remove merchant on-chain'}
              </button>
            )}
          </div>
        ) : (
          <button
            onClick={() => void handleAuthorize()}
            disabled={busy || !isOwner || isProtected || !merchant}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: 8,
              border: 'none',
              background: 'var(--accent)',
              color: '#fff',
              fontWeight: 600,
              opacity: busy || !isOwner ? 0.6 : 1,
            }}
          >
            {busy && busyAddress?.toLowerCase() === merchant?.toLowerCase()
              ? 'Confirming setWhitelist...'
              : 'Authorize merchant on-chain'}
          </button>
        )}

        {txHash && (
          <p style={{ marginTop: '0.65rem', fontSize: '0.75rem', color: 'var(--green)', wordBreak: 'break-word' }}>
            WhitelistUpdated submitted.
            {explorerBase ? (
              <>
                {' '}
                <a href={`${explorerBase}${txHash}`} target="_blank" rel="noreferrer" className="mono">
                  View on BaseScan →
                </a>
              </>
            ) : (
              <span className="mono"> tx {txHash}</span>
            )}
          </p>
        )}

        {localError && (
          <p style={{ marginTop: '0.65rem', fontSize: '0.75rem', color: 'var(--red)', wordBreak: 'break-word' }}>
            ⚠ {localError}
          </p>
        )}
      </div>
    </>
  );
}
