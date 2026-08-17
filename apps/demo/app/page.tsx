'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAccount, useWriteContract } from 'wagmi';
import { ChainStatusBadge } from '@/components/ChainStatusBadge';
import { OnChainPay } from '@/components/OnChainPay';
import { AGENT_REGISTRY_ADDRESS, CHAIN_ID } from '@/lib/wagmi';
import { agentRegistryAbi, hashAgentId } from '@cerberus/core/chain';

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

interface AgentRecord {
  agentId: string;
  publicKey: string;
  walletAddress: string;
  name: string;
  active: boolean;
  registeredAt: string;
}

interface AuditRecord {
  auditId: string;
  timestamp: string;
  finalDecision: string;
  request: { agentId?: string; to?: string; amount?: number; challengeNonce?: string };
  hash: string;
  layers?: LayerResult[];
  onChainSimulated?: boolean;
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
  const [activeTab, setActiveTab] = useState<'demo' | 'custom' | 'agents' | 'policy' | 'audit'>('demo');
  const [agents, setAgents] = useState<AgentRecord[]>([]);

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
  const [selectedAudit, setSelectedAudit] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [showAgentForm, setShowAgentForm] = useState(false);
  const [agentForm, setAgentForm] = useState({ agentId: '', name: '', walletAddress: '', publicKey: '' });
  const [agentMsg, setAgentMsg] = useState<string | null>(null);
  const [delegateAddress, setDelegateAddress] = useState('');
  const [delegateMsg, setDelegateMsg] = useState<string | null>(null);
  const { address: ownerWallet } = useAccount();
  const { writeContractAsync: writeRegistry, isPending: isDelegating } = useWriteContract();

  const refresh = useCallback(async () => {
    const [s, p, a, ag] = await Promise.all([
      fetch('/api/scenarios').then((r) => r.json()),
      fetch('/api/policy').then((r) => r.json()),
      fetch('/api/audit').then((r) => r.json()),
      fetch('/api/agents').then((r) => r.json()),
    ]);
    setScenarios(s);
    setPolicy(p);
    setAuditLog(a);
    setAgents(ag);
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

  async function toggleAgent(agent: AgentRecord) {
    await fetch(`/api/agents/${encodeURIComponent(agent.agentId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !agent.active }),
    });
    await refresh();
  }

  async function registerAgent() {
    setAgentMsg(null);
    const res = await fetch('/api/agents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(agentForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setAgentMsg(data.error ?? 'Registration failed');
      return;
    }
    setAgentForm({ agentId: '', name: '', walletAddress: '', publicKey: '' });
    setShowAgentForm(false);
    setSelectedAgentId(data.agentId);
    setAgentMsg('Agent registered successfully');
    await refresh();
  }

  async function bindDelegate(agentId: string) {
    setDelegateMsg(null);
    if (!AGENT_REGISTRY_ADDRESS || !ownerWallet) {
      setDelegateMsg('Connect the user wallet first');
      return;
    }
    if (!/^0x[a-fA-F0-9]{40}$/.test(delegateAddress)) {
      setDelegateMsg('Enter a valid delegate wallet address');
      return;
    }
    try {
      const hash = await writeRegistry({
        address: AGENT_REGISTRY_ADDRESS,
        abi: agentRegistryAbi,
        functionName: 'setAgentDelegate',
        args: [hashAgentId(agentId), delegateAddress as `0x${string}`],
        chainId: CHAIN_ID,
      });
      setDelegateMsg(`Delegate bound · tx ${hash.slice(0, 10)}…`);
    } catch (error) {
      setDelegateMsg(error instanceof Error ? error.message : 'Delegate binding failed');
    }
  }

  const blockedCount = auditLog.filter((r) => r.finalDecision === 'blocked').length;
  const approvedCount = auditLog.filter((r) => r.finalDecision === 'approved').length;
  const preventedAmount = auditLog.filter((r) => r.finalDecision === 'blocked').reduce((sum, r) => sum + Number(r.request.amount || 0), 0);
  const currentDailySpend = auditLog.filter((r) => r.finalDecision === 'approved').reduce((sum, r) => sum + Number(r.request.amount || 0), 0);

  return (
    <div className="app-shell" style={{ maxWidth: 1200, margin: '0 auto', padding: '2rem 1.5rem' }}>
      {/* Header */}
      <header className="app-header" style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
          <span className="brand-mark" style={{ fontSize: '1.35rem' }}>🐺</span>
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

      <div className="metric-grid" style={{ marginBottom: '1.5rem' }}>
        {[
          ['Blocked', blockedCount, 'var(--red)'],
          ['Approved', approvedCount, 'var(--green)'],
          ['Prevented amount', `$${preventedAmount}`, 'var(--yellow)'],
          ['Approved spend', `$${currentDailySpend}${policy ? ` / $${policy.maxDaily}` : ''}`, 'var(--accent)'],
        ].map(([label, value, color]) => (
          <div className="metric-card" key={String(label)} style={{ padding: '0.8rem 1rem', border: '1px solid var(--border)', borderRadius: 10, background: 'var(--bg-card)' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
            <div style={{ color: String(color), fontWeight: 700, fontSize: '1.35rem', marginTop: '0.2rem' }}>{value}</div>
          </div>
        ))}
      </div>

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
      <div className="tab-bar" style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem' }}>
        {(['demo', 'custom', 'agents', 'policy', 'audit'] as const).map((tab) => (
          <button
            className="tab-button"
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
            {tab === 'demo' ? 'Overview' : tab === 'custom' ? 'Custom Payment' : tab === 'agents' ? 'Agent Registry' : tab === 'policy' ? 'Policy Center' : 'Audit Log'}
          </button>
        ))}
        <button
          className="reset-button"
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

      <div className="content-grid" style={{ display: 'grid', gridTemplateColumns: result && (activeTab === 'demo' || activeTab === 'custom') ? '1fr 1fr' : '1fr', gap: '1.5rem' }}>
        {/* Left panel */}
        <div>
          {activeTab === 'demo' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {scenarios.map((s) => (
                    <button
                      className="scenario-card"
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
              <button
                onClick={() => runScenario('execution-block')}
                disabled={loading !== null}
                style={{ textAlign: 'left', padding: '1rem 1.25rem', borderRadius: 12, border: '1px solid var(--red)', background: 'var(--red-bg)', color: 'var(--text)' }}
              >
                <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>🛡️ Direct Gateway Attack · bypass MCP</div>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Simulate a payment sent directly to the Gateway. The on-chain whitelist remains the hard floor and rejects the non-whitelisted recipient.
                </p>
              </button>
            </div>
          )}

          {activeTab === 'agents' && (
            <div className="registry-grid">
              <div className="section-heading">
                <div>
                  <div className="section-label">Identity layer</div>
                  <h2>Registered Agents</h2>
                </div>
                <span className="count-badge">{agents.length} active record{agents.length === 1 ? '' : 's'}</span>
              </div>
              {agents.map((agent) => (
                <button className="registry-card" key={agent.agentId} onClick={() => setSelectedAgentId(selectedAgentId === agent.agentId ? null : agent.agentId)} style={{ textAlign: 'left', width: '100%' }}>
                  <div className="agent-avatar">{agent.name.slice(0, 1)}</div>
                  <div className="agent-main">
                    <div className="agent-title-row"><strong>{agent.name}</strong><span className={agent.active ? 'status-chip status-chip-green' : 'status-chip status-chip-red'}>{agent.active ? 'ACTIVE' : 'SUSPENDED'}</span></div>
                    <div className="mono agent-id">{agent.agentId}</div>
                    <div className="agent-meta"><span>Wallet <b className="mono">{agent.walletAddress.slice(0, 8)}…{agent.walletAddress.slice(-6)}</b></span><span>Registered {new Date(agent.registeredAt).toLocaleDateString()}</span></div>
                  </div>
                  <div className="agent-trust"><span>Trust</span><strong>Verified</strong></div>
                </button>
              ))}
              {selectedAgentId && (() => {
                const agent = agents.find((item) => item.agentId === selectedAgentId);
                if (!agent) return null;
                const activity = auditLog.filter((record) => record.request.agentId === agent.agentId);
                const spend = activity.filter((record) => record.finalDecision === 'approved').reduce((sum, record) => sum + Number(record.request.amount ?? 0), 0);
                return <div className="agent-detail-card">
                  <div className="section-heading"><div><div className="section-label">Agent detail</div><h2>{agent.name}</h2></div><button className="status-chip status-chip-red" onClick={(event) => { event.stopPropagation(); void toggleAgent(agent); }}>{agent.active ? 'SUSPEND AGENT' : 'ACTIVATE AGENT'}</button></div>
                  <div className="agent-detail-grid"><div><span className="section-label">Identity</span><div className="mono detail-value">{agent.agentId}</div><div className="mono detail-value">{agent.walletAddress}</div></div><div><span className="section-label">Session activity</span><div className="detail-stat"><strong>${spend}</strong><span>approved spend</span></div><div className="detail-stat"><strong>{activity.length}</strong><span>audit events</span></div></div></div>
                  <div className="agent-permissions"><span className="section-label">Permissions</span><span>✓ Challenge authentication</span><span>✓ Whitelisted recipients only</span><span>✕ Cannot modify Policy</span></div>
                  <div className="delegate-panel"><div><span className="section-label">Delegated wallet</span><p>Authorize a separate Agent key to request payments while this user wallet remains the payer.</p></div><div className="delegate-form"><input value={delegateAddress} placeholder="0x delegate wallet address" onChange={(event) => setDelegateAddress(event.target.value)} /><button className="primary-action" disabled={isDelegating} onClick={() => void bindDelegate(agent.agentId)}>{isDelegating ? 'Confirming…' : 'Bind Delegate'}</button></div>{delegateMsg && <div className="form-message">{delegateMsg}</div>}</div>
                </div>;
              })()}
              {!showAgentForm ? (
                <button className="empty-state-card" onClick={() => { setShowAgentForm(true); setAgentMsg(null); }} style={{ width: '100%', textAlign: 'left' }}><span>＋</span><div><strong>Register another agent</strong><p>Bind an Agent ID to a wallet and activate identity verification.</p></div><span className="coming-soon">Add agent</span></button>
              ) : (
                <div className="agent-form-card">
                  <div className="section-heading"><div><div className="section-label">New identity</div><h2>Register Agent</h2></div><button className="form-close" onClick={() => setShowAgentForm(false)}>×</button></div>
                  <div className="agent-form-grid">
                    {([['agentId', 'Agent ID', 'agent-research-002'], ['name', 'Display name', 'Research Agent'], ['walletAddress', 'Wallet address', '0x...'], ['publicKey', 'Public key (optional)', 'ed25519:...']] as const).map(([key, label, placeholder]) => <label key={key}><span>{label}</span><input value={agentForm[key]} placeholder={placeholder} onChange={(event) => setAgentForm({ ...agentForm, [key]: event.target.value })} /></label>)}
                  </div>
                  <div className="agent-form-actions"><button className="secondary-action" onClick={() => setShowAgentForm(false)}>Cancel</button><button className="primary-action" disabled={!agentForm.agentId || !agentForm.name || !agentForm.walletAddress} onClick={() => void registerAgent()}>Register Agent</button></div>
                  {agentMsg && <p className="form-message">{agentMsg}</p>}
                </div>
              )}
            </div>
          )}

          {activeTab === 'policy' && policy && (
            <div className="policy-center">
              <div className="section-heading"><div><div className="section-label">Control plane</div><h2>Policy Center</h2></div><span className="status-chip status-chip-green">ENFORCING</span></div>
              <div className="policy-hero"><div><span className="section-label">Current posture</span><h3>Layered payment protection is active</h3><p>Soft controls screen intent and budgets off-chain. The on-chain whitelist remains the non-bypassable hard floor.</p></div><div className="policy-score"><strong>3/3</strong><span>gates online</span></div></div>
              <div className="policy-grid">
                <div className="policy-block"><div className="section-label">Budget controls</div><div className="policy-stat"><span>Max / transaction</span><strong>${policy.maxPerTransaction}</strong></div><div className="policy-stat"><span>Daily limit</span><strong>${policy.maxDaily}</strong></div><div className="policy-stat"><span>Session limit</span><strong>${policy.maxSession}</strong></div></div>
                <div className="policy-block"><div className="section-label">Risk controls</div><div className="policy-stat"><span>Human approval above</span><strong>${policy.approvalThreshold}</strong></div><div className="policy-stat"><span>Blacklist entries</span><strong>{policy.blacklist.length}</strong></div><div className="policy-stat"><span>Whitelisted recipients</span><strong>{policy.whitelist.length}</strong></div></div>
              </div>
              <div className="policy-addresses"><div className="section-label">On-chain whitelist</div>{policy.whitelist.map((address) => <div className="address-row" key={address}><span className="status-dot" /> <span className="mono">{address}</span><span className="address-verified">VERIFIED</span></div>)}</div>
            </div>
          )}

          {activeTab === 'custom' && (
            <div className="panel"
              style={{
                padding: '1.25rem',
                borderRadius: 12,
                border: '1px solid var(--border)',
                background: 'var(--bg-card)',
              }}
            >
              <h3 style={{ marginBottom: '1rem', fontWeight: 600 }}>Custom Payment Request</h3>
              <label style={{ display: 'block', marginBottom: '0.75rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>
                  agentId · registered identity
                </span>
                <select
                  value={customForm.agentId}
                  onChange={(e) => setCustomForm({ ...customForm, agentId: e.target.value })}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: '0.8rem' }}
                >
                  {agents.length === 0 && <option value="">No registered agents</option>}
                  {agents.map((agent) => (
                    <option key={agent.agentId} value={agent.agentId}>
                      {agent.name} · {agent.agentId}{agent.active ? '' : ' · SUSPENDED'}
                    </option>
                  ))}
                </select>
              </label>
              {(['to', 'purpose', 'challengeSignature'] as const).map((field) => (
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
                    className="audit-item"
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
                      {r.request.to
                        ? `${r.request.agentId ?? 'unknown-agent'} → ${r.request.to.slice(0, 10)}... $${r.request.amount ?? 0}`
                        : `${r.request.agentId ?? 'unknown-agent'} → Challenge Request`}
                    </div>
                    <div className="mono" style={{ color: 'var(--text-muted)', fontSize: '0.65rem', marginTop: '0.25rem' }}>
                      hash: {r.hash.slice(0, 16)}...
                    </div>
                    <button onClick={() => setSelectedAudit(selectedAudit === r.auditId ? null : r.auditId)} style={{ marginTop: '0.55rem', border: 'none', background: 'transparent', color: 'var(--accent)', fontSize: '0.72rem', padding: 0 }}>
                      {selectedAudit === r.auditId ? 'Hide trace' : 'View trace'} →
                    </button>
                    {selectedAudit === r.auditId && (
                      <div style={{ marginTop: '0.65rem', paddingTop: '0.55rem', borderTop: '1px solid var(--border)' }}>
                        {(r.layers ?? []).map((layer) => (
                          <div key={layer.layer} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', marginBottom: '0.3rem' }}>
                            <span>{LAYER_META[layer.layer]?.label ?? layer.layer}</span>
                            <span style={{ color: layer.passed ? 'var(--green)' : 'var(--red)' }}>{layer.passed ? 'ALLOW' : 'BLOCK'}</span>
                          </div>
                        ))}
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.68rem', marginTop: '0.35rem' }}>
                          {r.onChainSimulated ? 'Policy evidence: simulated (deploy contracts for live chain reads)' : 'Policy evidence: on-chain'}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Policy sidebar — interactive limits */}
          {policy && (activeTab === 'demo' || activeTab === 'custom') && (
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
        {result && (activeTab === 'demo' || activeTab === 'custom') && (
          <div className="panel"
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
                    {Boolean(layer.details?.chainMode) && (
                      <p style={{ fontSize: '0.7rem', color: 'var(--accent)', marginTop: '0.25rem' }} className="mono">
                        chain: {String(layer.details?.chainMode)} · {String(layer.details?.policyType ?? '')}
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
