'use client';

import { useEffect, useState } from 'react';

interface ChainStatus {
  onChainEnabled: boolean;
  chainId: number;
  contracts: {
    policy: string | null;
    gateway: string | null;
  };
  explorer: string | null;
}

export function ChainStatusBadge() {
  const [status, setStatus] = useState<ChainStatus | null>(null);

  useEffect(() => {
    fetch('/api/chain')
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => null);
  }, []);

  if (!status) return null;

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.35rem',
        fontSize: '0.75rem',
        padding: '0.25rem 0.6rem',
        borderRadius: 999,
        border: '1px solid',
        borderColor: status.onChainEnabled ? 'var(--green)' : 'var(--yellow)',
        background: status.onChainEnabled ? 'var(--green-bg)' : 'var(--yellow-bg)',
        color: status.onChainEnabled ? 'var(--green)' : 'var(--yellow)',
      }}
    >
      <span>{status.onChainEnabled ? '⛓️ On-chain' : '⚡ Simulated'}</span>
      {status.onChainEnabled && status.contracts.policy && (
        <span className="mono" style={{ opacity: 0.8 }}>
          Policy {status.contracts.policy.slice(0, 6)}...
        </span>
      )}
    </div>
  );
}
