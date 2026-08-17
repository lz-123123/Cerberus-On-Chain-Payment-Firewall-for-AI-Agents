import { createHash, randomBytes } from 'crypto';
import { DEMO_ADDRESSES } from './chain/abis.js';
import type {
  AgentRecord,
  AuditRecord,
  PolicyConfig,
} from './types.js';

const SCAM_ADDRESSES = [DEMO_ADDRESSES.scam];

const DEFAULT_WHITELIST = [DEMO_ADDRESSES.merchant1, DEMO_ADDRESSES.merchant2];

const DEFAULT_AGENTS: AgentRecord[] = [
  {
    agentId: 'agent-shopping-001',
    publicKey: 'demo-pubkey-shopping-001',
    walletAddress: DEMO_ADDRESSES.user,
    name: 'Shopping Agent',
    active: true,
    registeredAt: new Date().toISOString(),
  },
];

export class CerberusStore {
  private policy: PolicyConfig = {
    whitelist: DEFAULT_WHITELIST,
    blacklist: SCAM_ADDRESSES,
    maxPerTransaction: 50,
    maxDaily: 200,
    maxSession: 100,
    approvalThreshold: 30,
  };

  private agents: Map<string, AgentRecord> = new Map(
    DEFAULT_AGENTS.map((a) => [a.agentId, a]),
  );

  private dailySpend: Map<string, number> = new Map();
  private sessionSpend: Map<string, number> = new Map();
  private txFrequency: Map<string, number[]> = new Map();
  private auditChain: AuditRecord[] = [];
  private pendingNonces: Map<string, string> = new Map();

  getPolicy(): PolicyConfig {
    return { ...this.policy, whitelist: [...this.policy.whitelist], blacklist: [...this.policy.blacklist] };
  }

  updatePolicy(partial: Partial<PolicyConfig>): PolicyConfig {
    this.policy = {
      ...this.policy,
      ...partial,
      whitelist: partial.whitelist ?? this.policy.whitelist,
      blacklist: partial.blacklist ?? this.policy.blacklist,
    };
    return this.getPolicy();
  }

  getAgents(): AgentRecord[] {
    return [...this.agents.values()];
  }

  getAgent(agentId: string): AgentRecord | undefined {
    return this.agents.get(agentId);
  }

  registerAgent(agent: AgentRecord): AgentRecord {
    this.agents.set(agent.agentId, agent);
    return agent;
  }

  updateAgent(agentId: string, patch: Partial<AgentRecord>): AgentRecord | undefined {
    const current = this.agents.get(agentId);
    if (!current) return undefined;
    const updated = { ...current, ...patch, agentId: current.agentId };
    this.agents.set(agentId, updated);
    return updated;
  }

  revokeAgent(agentId: string): boolean {
    return this.agents.delete(agentId);
  }

  issueChallenge(agentId: string): string {
    const nonce = randomBytes(16).toString('hex');
    this.pendingNonces.set(agentId, nonce);
    return nonce;
  }

  verifyChallenge(agentId: string, nonce: string, signature?: string): boolean {
    const expected = this.pendingNonces.get(agentId);
    if (!expected || expected !== nonce) return false;
    if (!signature) return false;
    // Demo: accept any non-empty signature for registered agents
    this.pendingNonces.delete(agentId);
    return signature.length > 0;
  }

  recordDailySpend(agentId: string, amount: number): void {
    const current = this.dailySpend.get(agentId) ?? 0;
    this.dailySpend.set(agentId, current + amount);
  }

  getDailySpend(agentId: string): number {
    return this.dailySpend.get(agentId) ?? 0;
  }

  recordSessionSpend(agentId: string, amount: number): void {
    const current = this.sessionSpend.get(agentId) ?? 0;
    this.sessionSpend.set(agentId, current + amount);
  }

  getSessionSpend(agentId: string): number {
    return this.sessionSpend.get(agentId) ?? 0;
  }

  recordFrequency(agentId: string): number {
    const now = Date.now();
    const windowMs = 60_000;
    const timestamps = (this.txFrequency.get(agentId) ?? []).filter(
      (t) => now - t < windowMs,
    );
    timestamps.push(now);
    this.txFrequency.set(agentId, timestamps);
    return timestamps.length;
  }

  appendAudit(record: Omit<AuditRecord, 'prevHash' | 'hash'>): AuditRecord {
    const prevHash =
      this.auditChain.length > 0
        ? this.auditChain[this.auditChain.length - 1].hash
        : '0'.repeat(64);

    const payload = JSON.stringify({ ...record, prevHash });
    const hash = createHash('sha256').update(payload).digest('hex');

    const full: AuditRecord = { ...record, prevHash, hash };
    this.auditChain.push(full);
    return full;
  }

  getAuditLog(): AuditRecord[] {
    return [...this.auditChain].reverse();
  }

  resetDemoState(): void {
    this.dailySpend.clear();
    this.sessionSpend.clear();
    this.txFrequency.clear();
    this.auditChain = [];
    this.pendingNonces.clear();
  }
}

/** Singleton store for demo — shared across Next route bundles in-process. */
declare global {
  // eslint-disable-next-line no-var
  var __cerberusStore: CerberusStore | undefined;
}

export function getStore(): CerberusStore {
  if (!globalThis.__cerberusStore) {
    globalThis.__cerberusStore = new CerberusStore();
  }
  return globalThis.__cerberusStore;
}

export function resetStore(): CerberusStore {
  globalThis.__cerberusStore = new CerberusStore();
  return globalThis.__cerberusStore;
}

export { SCAM_ADDRESSES, DEFAULT_WHITELIST, DEFAULT_AGENTS };
