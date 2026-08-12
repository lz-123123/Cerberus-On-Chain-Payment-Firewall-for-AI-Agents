'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChainStatusBadge } from '@/components/ChainStatusBadge';
import { OnChainPay } from '@/components/OnChainPay';

interface LayerResult {
  layer: string;
  decision: string;
  passed: boolean;
  reasons: string[];
  details?: Record<string, unknown>;
}

interface FirewallResult {
  decision: string;
  layers: LayerResult[];
  auditId: string;
  timestamp: string;
  message: string;
}

interface Scenario {
  id: string;
  title: string;
  description: string;
  emoji: string;
  expectedOutcome: string;
  blockedLayer?: string;
}

interface Policy {
  whitelist: string[];
  blacklist: string[];
  maxPerTransaction: number;
  maxDaily: number;
  maxSession: number;
  approvalThreshold: number;
}

interface AuditRecord {
  auditId: string;
  timestamp: string;
  finalDecision: string;
  request: { agentId: string; to: string; amount: number };
  hash: string;
}

const LAYER_META: Record<string, { label: string; color: string; num: number }> = {
  identity: { label: 'Identity', color: 'var(--layer1)', num: 1 },
  risk: { label: 'Risk Control', color: 'var(--layer2)', num: 2 },
  execution: { label: 'Execution', color: 'var(--layer3)', num: 3 },
};

export default function DemoPage() {
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [auditLog, setAuditLog] = useState<AuditRecord[]>([]);
  const [result, setResult] = useState<FirewallResult | null>(null);
  const [lastRequest, setLastRequest] = useState<{ agentId: string; to: string; amount: number } | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'demo' | 'custom' | 'audit'>('demo');

  const [customForm, setCustomForm] = useState({
    agentId: 'agent-shopping-001',
    to: '0x1111111111111111111111111111111111111111',
    amount: 25,
    purpose: 'Purchase running shoes',
    challengeSignature: 'demo-valid-signature',
  });

  const [policyDraft, setPolicyDraft] = useState({
    maxPerTransaction: 50,
    maxDaily: 200,
    maxSession: 100,
  });
  const [policySaving, setPolicySaving] = useState(false);
  const [policyMsg, setPolicyMsg] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [s, p, a] = await Promise.all([
      fetch('/api/scenarios').then((r) => r.json()),
      fetch('/api/policy').then((r) => r.json()),
      fetch('/api/audit').then((r) => r.json()),
    ]);
    setScenarios(s);
    setPolicy(p);
    setAuditLog(a);
    setPolicyDraft({
      maxPerTransaction: p.maxPerTransaction,
      maxDaily: p.maxDaily,
      maxSession: p.maxSession,
    });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function runScenario(id: string) {
    setLoading(id);
    setResult(null);
    try {
      const res = await fetch(`/api/evaluate?scenario=${id}`);
      const data = await res.json();
      setResult(data.result);
      setLastRequest(data.request);
      await refresh();
    } finally {
      setLoading(null);
    }
  }

  async function runCustom() {
    setLoading('custom');
    setResult(null);
    try {
      const challengeRes = await fetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: customForm.agentId,
          challengeNonce: 'pending',
        }),
      });
      const challengeData = await challengeRes.json();
      const issuedNonce =
        challengeData.layers?.[0]?.details?.issuedNonce as string | undefined;

      const res = await fetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...customForm,
          challengeNonce: issuedNonce ?? 'demo-nonce',
        }),
      });
      const data = await res.json();
      setResult(data);
      setLastRequest({
        agentId: customForm.agentId,
        to: customForm.to,
        amount: customForm.amount,
      });
      await refresh();
    } finally {
      setLoading(null);
    }
  }

  async function resetDemo() {
    await fetch('/api/policy', { method: 'DELETE' });
    setResult(null);
    setPolicyMsg(null);
    await refresh();
  }

  async function savePolicyLimits() {
    setPolicySaving(true);
    setPolicyMsg(null);
    try {
      const res = await fetch('/api/policy', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          maxPerTransaction: Number(policyDraft.maxPerTransaction),
          maxDaily: Number(policyDraft.maxDaily),
          maxSession: Number(policyDraft.maxSession),
        }),
      });
      const p = await res.json();
      setPolicy(p);
      setPolicyDraft({
        maxPerTransaction: p.maxPerTransaction,
        maxDaily: p.maxDaily,
        maxSession: p.maxSession,
      });
      setPolicyMsg('Demo Policy updated (Layer 2 takes effect immediately)');
    } catch {
      setPolicyMsg('Save failed — please try again');
    } finally {
      setPolicySaving(false);
    }
  }

  function decisionStyle(decision: string) {
    if (decision === 'approved') return { color: 'var(--green)', bg: 'var(--green-bg)' };
    if (decision === 'pending_approval') return { color: 'var(--yellow)', bg: 'var(--yellow-bg)' };
    return { color: 'var(--red)', bg: 'var(--red-bg)' };
  }

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '2rem 1.5rem' }}>
      {/* Header */}
      <header style={{ marginBottom: '2.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
          <span style={{ fontSize: '2rem' }}>🐺</span>
          <h1 style={{ fontSize: '2rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
            Cerberus
          </h1>
          <span
            style={{
              fontSize: '0.75rem',
              padding: '0.2rem 0.6rem',
              borderRadius: 999,
              background: 'var(--accent-glow)',
              color: 'var(--accent)',
              border: '1px solid var(--accent)',
            }}
          >
            DEMO
          </span>
          <ChainStatusBadge />
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '1.05rem' }}>
          Three-layer payment firewall for AI agents — Identity → Risk Control → On-chain Policy
        </p>
      </header>

      {/* Architecture strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr auto 1fr',
          gap: '0.5rem',
          alignItems: 'center',
          marginBottom: '2rem',
          padding: '1rem',
          background: 'var(--bg-card)',
          borderRadius: 12,
          border: '1px solid var(--border)',
        }}
      >
        {(['identity', 'risk', 'execution'] as const).map((layer, i) => (
          <div key={layer} style={{ textAlign: 'center' }}>
            {i > 0 && <span style={{ display: 'none' }} />}
            <div
              style={{
                fontSize: '0.7rem',
                color: LAYER_META[layer].color,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
              }}
            >
              Layer {LAYER_META[layer].num}
            </div>
            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{LAYER_META[layer].label}</div>
          </div>
        )).reduce<(React.ReactNode)[]>((acc, el, i) => {
          if (i > 0) acc.push(<div key={`arrow-${i}`} style={{ color: 'var(--text-muted)' }}>→</div>);
          acc.push(el);
          return acc;
        }, [])}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem' }}>
        {(['demo', 'custom', 'audit'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: 8,
              border: '1px solid',
              borderColor: activeTab === tab ? 'var(--accent)' : 'var(--border)',
              background: activeTab === tab ? 'var(--accent-glow)' : 'transparent',
              color: activeTab === tab ? 'var(--accent)' : 'var(--text-muted)',
              fontWeight: 500,
              fontSize: '0.875rem',
            }}
          >
            {tab === 'demo' ? 'Demo Scenarios' : tab === 'custom' ? 'Custom Payment' : 'Audit Log'}
          </button>
        ))}
        <button
          onClick={resetDemo}
          style={{
            marginLeft: 'auto',
            padding: '0.5rem 1rem',
            borderRadius: 8,
            border: '1px solid var(--border)',
            background: 'transparent',
            color: 'var(--text-muted)',
            fontSize: '0.875rem',
          }}
        >
          Reset Demo
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: result ? '1fr 1fr' : '1fr', gap: '1.5rem' }}>
        {/* Left panel */}
        <div>
          {activeTab === 'demo' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {scenarios.map((s) => (
                <button
                  key={s.id}
                  onClick={() => runScenario(s.id)}
                  disabled={loading !== null}
                  style={{
                    textAlign: 'left',
                    padding: '1rem 1.25rem',
                    borderRadius: 12,
                    border: '1px solid var(--border)',
                    background: loading === s.id ? 'var(--bg-hover)' : 'var(--bg-card)',
                    color: 'var(--text)',
                    transition: 'border-color 0.15s',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                    <span style={{ fontSize: '1.25rem' }}>{s.emoji}</span>
                    <span style={{ fontWeight: 600 }}>{s.title}</span>
                    {loading === s.id && (
                      <span style={{ fontSize: '0.75rem', color: 'var(--accent)' }}>Running...</span>
                    )}
                  </div>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                    {s.description}
                  </p>
                </button>
              ))}
            </div>
          )}

          {activeTab === 'custom' && (
            <div
              style={{
                padding: '1.25rem',
                borderRadius: 12,
                border: '1px solid var(--border)',
                background: 'var(--bg-card)',
              }}
            >
              <h3 style={{ marginBottom: '1rem', fontWeight: 600 }}>Custom Payment Request</h3>
              {(['agentId', 'to', 'purpose', 'challengeSignature'] as const).map((field) => (
                <label key={field} style={{ display: 'block', marginBottom: '0.75rem' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>
                    {field}
                  </span>
                  <input
                    value={customForm[field]}
                    onChange={(e) => setCustomForm({ ...customForm, [field]: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      borderRadius: 8,
                      border: '1px solid var(--border)',
                      background: 'var(--bg)',
                      color: 'var(--text)',
                      fontSize: '0.8rem',
                    }}
                  />
                </label>
              ))}
              <label style={{ display: 'block', marginBottom: '1rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>
                  amount (USD)
                </span>
                <input
                  type="number"
                  value={customForm.amount}
                  onChange={(e) => setCustomForm({ ...customForm, amount: Number(e.target.value) })}
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: 'var(--bg)',
                    color: 'var(--text)',
                    fontSize: '0.8rem',
                  }}
                />
              </label>
              <button
                onClick={runCustom}
                disabled={loading !== null}
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  borderRadius: 8,
                  border: 'none',
                  background: 'var(--accent)',
                  color: '#fff',
                  fontWeight: 600,
                }}
              >
                {loading === 'custom' ? 'Evaluating...' : 'Run Firewall'}
              </button>
            </div>
          )}

          {activeTab === 'audit' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {auditLog.length === 0 && (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>No audit records yet. Run a scenario first.</p>
              )}
              {auditLog.map((r) => {
                const ds = decisionStyle(r.finalDecision);
                return (
                  <div
                    key={r.auditId}
                    style={{
                      padding: '0.75rem 1rem',
                      borderRadius: 8,
                      border: '1px solid var(--border)',
                      background: 'var(--bg-card)',
                      fontSize: '0.8rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                      <span
                        style={{
                          color: ds.color,
                          background: ds.bg,
                          padding: '0.1rem 0.5rem',
                          borderRadius: 4,
                          fontWeight: 600,
                          fontSize: '0.7rem',
                          textTransform: 'uppercase',
                        }}
                      >
                        {r.finalDecision}
                      </span>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>
                        {new Date(r.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="mono" style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                      {r.request.agentId} → {r.request.to.slice(0, 10)}... ${r.request.amount}
                    </div>
                    <div className="mono" style={{ color: 'var(--text-muted)', fontSize: '0.65rem', marginTop: '0.25rem' }}>
                      hash: {r.hash.slice(0, 16)}...
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Policy sidebar — interactive limits */}
          {policy && activeTab !== 'audit' && (
            <div
              style={{
                marginTop: '1.5rem',
                padding: '1rem',
                borderRadius: 12,
                border: '1px solid var(--border)',
                background: 'var(--bg-card)',
                fontSize: '0.8rem',
              }}
            >
              <h4
                style={{
                  fontWeight: 600,
                  marginBottom: '0.35rem',
                  color: 'var(--text-muted)',
                  fontSize: '0.75rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                Active Policy (editable)
              </h4>
              <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.85rem', lineHeight: 1.45 }}>
                Change the per-tx limit, click Save, then re-run &quot;5 · Amount Limit Block&quot; to see the new threshold.
                In on-chain mode, Policy.maxPerTx on-chain remains the hard floor set at deploy (default $50).
              </p>

              {(
                [
                  { key: 'maxPerTransaction', label: 'Max / tx ($)' },
                  { key: 'maxDaily', label: 'Daily ($)' },
                  { key: 'maxSession', label: 'Session ($)' },
                ] as const
              ).map(({ key, label }) => (
                <label key={key} style={{ display: 'block', marginBottom: '0.65rem' }}>
                  <span
                    style={{
                      fontSize: '0.72rem',
                      color: 'var(--text-muted)',
                      display: 'block',
                      marginBottom: '0.2rem',
                    }}
                  >
                    {label}
                  </span>
                  <input
                    type="number"
                    min={1}
                    value={policyDraft[key]}
                    onChange={(e) =>
                      setPolicyDraft({
                        ...policyDraft,
                        [key]: Number(e.target.value),
                      })
                    }
                    style={{
                      width: '100%',
                      padding: '0.45rem 0.65rem',
                      borderRadius: 8,
                      border: '1px solid var(--border)',
                      background: 'var(--bg)',
                      color: 'var(--text)',
                      fontSize: '0.85rem',
                    }}
                  />
                </label>
              ))}

              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '0.25rem' }}>
                <button
                  onClick={savePolicyLimits}
                  disabled={policySaving}
                  style={{
                    padding: '0.45rem 0.9rem',
                    borderRadius: 8,
                    border: 'none',
                    background: 'var(--accent)',
                    color: '#fff',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    opacity: policySaving ? 0.6 : 1,
                  }}
                >
                  {policySaving ? 'Saving...' : 'Save Limits'}
                </button>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  Approval &gt; ${policy.approvalThreshold}
                </span>
              </div>
              {policyMsg && (
                <p style={{ marginTop: '0.5rem', fontSize: '0.72rem', color: 'var(--green)' }}>{policyMsg}</p>
              )}

              <div style={{ marginTop: '0.85rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '0.35rem' }}>
                  Whitelist (recipients · Layer 3)
                </div>
                {policy.whitelist.map((addr) => (
                  <div key={addr} className="mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                    {addr.slice(0, 10)}…{addr.slice(-6)}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right panel — Result */}
        {result && (
          <div
            style={{
              padding: '1.25rem',
              borderRadius: 12,
              border: '1px solid var(--border)',
              background: 'var(--bg-card)',
              position: 'sticky',
              top: '1rem',
              alignSelf: 'start',
            }}
          >
            <h3 style={{ fontWeight: 600, marginBottom: '1rem' }}>Firewall Decision</h3>

            {(() => {
              const ds = decisionStyle(result.decision);
              return (
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    borderRadius: 8,
                    background: ds.bg,
                    border: `1px solid ${ds.color}`,
                    marginBottom: '1.25rem',
                  }}
                >
                  <div style={{ color: ds.color, fontWeight: 700, fontSize: '1.1rem', textTransform: 'uppercase' }}>
                    {result.decision}
                  </div>
                  <div style={{ fontSize: '0.85rem', marginTop: '0.35rem', lineHeight: 1.5 }}>{result.message}</div>
                </div>
              );
            })()}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {result.layers.map((layer) => {
                const meta = LAYER_META[layer.layer];
                return (
                  <div
                    key={layer.layer}
                    style={{
                      padding: '0.75rem',
                      borderRadius: 8,
                      border: '1px solid var(--border)',
                      borderLeft: `3px solid ${meta?.color ?? 'var(--border)'}`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <span style={{ fontWeight: 600, fontSize: '0.85rem', color: meta?.color }}>
                        Layer {meta?.num}: {meta?.label}
                      </span>
                      <span style={{ fontSize: '1rem' }}>{layer.passed ? '✅' : '❌'}</span>
                    </div>
                    {layer.reasons.map((r, i) => (
                      <p key={i} style={{ fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                        {r}
                      </p>
                    ))}
                    {layer.details?.chainMode && (
                      <p style={{ fontSize: '0.7rem', color: 'var(--accent)', marginTop: '0.25rem' }} className="mono">
                        chain: {String(layer.details.chainMode)} · {String(layer.details.policyType ?? '')}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div style={{ marginTop: '1rem', fontSize: '0.7rem', color: 'var(--text-muted)' }} className="mono">
              audit: {result.auditId.slice(0, 8)}... · {result.timestamp}
            </div>

            {lastRequest && (
              <OnChainPay
                agentId={lastRequest.agentId}
                to={lastRequest.to}
                amountUsd={lastRequest.amount}
                enabled={result.decision === 'approved'}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
