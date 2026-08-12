import type { ExecutionCheckInput, LayerResult } from '../types.js';
import { getStore } from '../store.js';
import { validateOnChainPolicyAsync } from '../chain/client.js';

function normalizeAddress(addr: string): string {
  return addr.toLowerCase().trim();
}

/** @deprecated Use verifyExecutionAsync when on-chain is enabled */
export function validateOnChainPolicy(
  to: string,
  amount: number,
): { valid: boolean; reason?: string } {
  const store = getStore();
  const policy = store.getPolicy();
  const normalized = normalizeAddress(to);

  if (!policy.whitelist.map(normalizeAddress).includes(normalized)) {
    return {
      valid: false,
      reason: `On-chain Policy revert: recipient not on whitelist`,
    };
  }

  if (amount > policy.maxPerTransaction) {
    return {
      valid: false,
      reason: `On-chain Policy revert: exceeds maxPerTransaction`,
    };
  }

  return { valid: true };
}

export async function verifyExecutionAsync(
  input: ExecutionCheckInput,
): Promise<LayerResult> {
  const store = getStore();
  const policy = store.getPolicy();
  const reasons: string[] = [];

  const dailySpend = store.getDailySpend(input.agentId);
  if (dailySpend + input.amount > policy.maxDaily) {
    return {
      layer: 'execution',
      decision: 'block',
      passed: false,
      reasons: [
        `Daily budget exceeded: $${dailySpend} spent + $${input.amount} requested > $${policy.maxDaily} limit`,
      ],
      details: { dailySpend, requested: input.amount, limit: policy.maxDaily },
    };
  }

  const sessionSpend = store.getSessionSpend(input.agentId);
  if (sessionSpend + input.amount > policy.maxSession) {
    return {
      layer: 'execution',
      decision: 'block',
      passed: false,
      reasons: [
        `Session budget exceeded: $${sessionSpend} + $${input.amount} > $${policy.maxSession} limit`,
      ],
      details: { sessionSpend, requested: input.amount, limit: policy.maxSession },
    };
  }

  const onChain = await validateOnChainPolicyAsync(input.to, input.amount);
  if (!onChain.valid) {
    return {
      layer: 'execution',
      decision: 'block',
      passed: false,
      reasons: [onChain.reason!],
      details: {
        onChainValidated: false,
        policyType: onChain.mode === 'on-chain' ? 'Policy.sol' : 'simulated Policy.sol',
        chainMode: onChain.mode,
      },
    };
  }

  reasons.push('Budget sandbox passed');
  reasons.push(
    onChain.mode === 'on-chain'
      ? 'On-chain Policy.validateWithReason() succeeded'
      : 'On-chain Policy.validate() succeeded (simulated — deploy contracts to enable)',
  );

  return {
    layer: 'execution',
    decision: 'allow',
    passed: true,
    reasons,
    details: {
      dailySpend,
      sessionSpend,
      onChainValidated: true,
      mandateCheck: 'passed',
      chainMode: onChain.mode,
    },
  };
}

export function verifyExecution(input: ExecutionCheckInput): LayerResult {
  // Sync fallback for MCP servers — uses in-memory simulation only
  const store = getStore();
  const policy = store.getPolicy();
  const reasons: string[] = [];

  const dailySpend = store.getDailySpend(input.agentId);
  if (dailySpend + input.amount > policy.maxDaily) {
    return {
      layer: 'execution',
      decision: 'block',
      passed: false,
      reasons: [
        `Daily budget exceeded: $${dailySpend} spent + $${input.amount} requested > $${policy.maxDaily} limit`,
      ],
      details: { dailySpend, requested: input.amount, limit: policy.maxDaily },
    };
  }

  const sessionSpend = store.getSessionSpend(input.agentId);
  if (sessionSpend + input.amount > policy.maxSession) {
    return {
      layer: 'execution',
      decision: 'block',
      passed: false,
      reasons: [
        `Session budget exceeded: $${sessionSpend} + $${input.amount} > $${policy.maxSession} limit`,
      ],
      details: { sessionSpend, requested: input.amount, limit: policy.maxSession },
    };
  }

  const onChain = validateOnChainPolicy(input.to, input.amount);
  if (!onChain.valid) {
    return {
      layer: 'execution',
      decision: 'block',
      passed: false,
      reasons: [onChain.reason!],
      details: {
        onChainValidated: false,
        policyType: 'simulated Policy.sol',
        chainMode: 'simulated',
      },
    };
  }

  reasons.push('Budget sandbox passed');
  reasons.push('On-chain Policy.validate() succeeded (simulated)');

  return {
    layer: 'execution',
    decision: 'allow',
    passed: true,
    reasons,
    details: {
      dailySpend,
      sessionSpend,
      onChainValidated: true,
      mandateCheck: 'passed',
      chainMode: 'simulated',
    },
  };
}

export function recordSuccessfulPayment(agentId: string, amount: number): void {
  const store = getStore();
  store.recordDailySpend(agentId, amount);
  store.recordSessionSpend(agentId, amount);
}