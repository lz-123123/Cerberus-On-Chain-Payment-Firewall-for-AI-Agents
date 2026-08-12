export type LayerName = 'identity' | 'risk' | 'execution';

export type LayerDecision = 'allow' | 'block' | 'throttle';

export type FirewallDecision = 'approved' | 'blocked' | 'pending_approval';

export interface PaymentRequest {
  agentId: string;
  to: string;
  amount: number;
  purpose?: string;
  /** Ed25519-style challenge signature (demo: hex string) */
  challengeSignature?: string;
  /** Nonce issued by identity layer */
  challengeNonce?: string;
}

export interface PolicyConfig {
  /** Whitelisted recipient addresses (lowercase) */
  whitelist: string[];
  /** Blocked scam addresses (lowercase) */
  blacklist: string[];
  maxPerTransaction: number;
  maxDaily: number;
  maxSession: number;
  /** Amount above which human approval is required */
  approvalThreshold: number;
}

export interface AgentRecord {
  agentId: string;
  publicKey: string;
  walletAddress: string;
  name: string;
  active: boolean;
  registeredAt: string;
}

export interface LayerResult {
  layer: LayerName;
  decision: LayerDecision;
  passed: boolean;
  reasons: string[];
  details?: Record<string, unknown>;
}

export interface AuditRecord {
  auditId: string;
  timestamp: string;
  request: PaymentRequest;
  layers: LayerResult[];
  finalDecision: FirewallDecision;
  prevHash: string;
  hash: string;
  onChainSimulated: boolean;
}

export interface FirewallResult {
  decision: FirewallDecision;
  layers: LayerResult[];
  auditId: string;
  timestamp: string;
  message: string;
}

export interface IdentityVerifyInput {
  agentId: string;
  challengeNonce?: string;
  challengeSignature?: string;
}

export interface RiskCheckInput {
  agentId: string;
  to: string;
  amount: number;
  purpose?: string;
}

export interface ExecutionCheckInput {
  agentId: string;
  to: string;
  amount: number;
}
