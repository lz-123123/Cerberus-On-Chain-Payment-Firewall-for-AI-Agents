import { v4 as uuidv4 } from 'uuid';
import { verifyIdentity } from './layers/identity.js';
import { screenRisk } from './layers/risk.js';
import { verifyExecution, verifyExecutionAsync } from './layers/execution.js';
import { getStore } from './store.js';
import type { FirewallResult, LayerResult, PaymentRequest } from './types.js';

export class CerberusFirewall {
  /** Sync pipeline — simulated on-chain Policy (MCP / local) */
  evaluate(request: PaymentRequest): FirewallResult {
    const store = getStore();
    const policy = store.getPolicy();
    const layers: LayerResult[] = [];
    const timestamp = new Date().toISOString();
    const auditId = uuidv4();

    const identityResult = verifyIdentity({
      agentId: request.agentId,
      challengeNonce: request.challengeNonce,
      challengeSignature: request.challengeSignature,
    });
    layers.push(identityResult);
    if (!identityResult.passed) {
      return this.finalize(request, layers, 'blocked', auditId, timestamp,
        identityResult.reasons[0] ?? 'Identity verification failed');
    }

    const riskResult = screenRisk({
      agentId: request.agentId,
      to: request.to,
      amount: request.amount,
      purpose: request.purpose,
    });
    layers.push(riskResult);
    if (!riskResult.passed) {
      return this.finalize(request, layers, 'blocked', auditId, timestamp,
        riskResult.reasons[0] ?? 'Risk screening failed');
    }

    const executionResult = verifyExecution({
      agentId: request.agentId,
      to: request.to,
      amount: request.amount,
    });
    layers.push(executionResult);
    if (!executionResult.passed) {
      return this.finalize(request, layers, 'blocked', auditId, timestamp,
        executionResult.reasons[0] ?? 'Execution verification failed');
    }

    if (request.amount > policy.approvalThreshold) {
      return this.finalize(request, layers, 'pending_approval', auditId, timestamp,
        `Payment requires human approval: $${request.amount} exceeds threshold $${policy.approvalThreshold}`);
    }

    return this.finalize(request, layers, 'approved', auditId, timestamp,
      `Payment approved: $${request.amount} to ${request.to}`);
  }

  /** Async pipeline — calls Policy.sol via RPC when ONCHAIN_ENABLED=true */
  async evaluateAsync(request: PaymentRequest): Promise<FirewallResult> {
    const store = getStore();
    const policy = store.getPolicy();
    const layers: LayerResult[] = [];
    const timestamp = new Date().toISOString();
    const auditId = uuidv4();

    const identityResult = verifyIdentity({
      agentId: request.agentId,
      challengeNonce: request.challengeNonce,
      challengeSignature: request.challengeSignature,
    });
    layers.push(identityResult);
    if (!identityResult.passed) {
      return this.finalize(request, layers, 'blocked', auditId, timestamp,
        identityResult.reasons[0] ?? 'Identity verification failed');
    }

    const riskResult = screenRisk({
      agentId: request.agentId,
      to: request.to,
      amount: request.amount,
      purpose: request.purpose,
    });
    layers.push(riskResult);
    if (!riskResult.passed) {
      return this.finalize(request, layers, 'blocked', auditId, timestamp,
        riskResult.reasons[0] ?? 'Risk screening failed');
    }

    const executionResult = await verifyExecutionAsync({
      agentId: request.agentId,
      to: request.to,
      amount: request.amount,
    });
    layers.push(executionResult);
    if (!executionResult.passed) {
      return this.finalize(request, layers, 'blocked', auditId, timestamp,
        executionResult.reasons[0] ?? 'Execution verification failed');
    }

    if (request.amount > policy.approvalThreshold) {
      return this.finalize(request, layers, 'pending_approval', auditId, timestamp,
        `Payment requires human approval: $${request.amount} exceeds threshold $${policy.approvalThreshold}`);
    }

    return this.finalize(request, layers, 'approved', auditId, timestamp,
      `Payment approved: $${request.amount} to ${request.to}`);
  }

  private finalize(
    request: PaymentRequest,
    layers: LayerResult[],
    decision: FirewallResult['decision'],
    auditId: string,
    timestamp: string,
    message: string,
  ): FirewallResult {
    const store = getStore();
    const executionLayer = layers.find((l) => l.layer === 'execution');
    const chainMode = executionLayer?.details?.chainMode as string | undefined;

    // Challenge issuance is an identity handshake, not a payment attempt.
    // Custom Payment performs this preflight request without `to`/`amount`; do
    // not mix it into the payment audit chain or it appears as a false block.
    if (typeof request.to === 'string' && typeof request.amount === 'number') {
      store.appendAudit({
        auditId,
        timestamp,
        request,
        layers,
        finalDecision: decision,
        onChainSimulated: chainMode !== 'on-chain',
      });
    }

    return { decision, layers, auditId, timestamp, message };
  }
}

export const firewall = new CerberusFirewall();
