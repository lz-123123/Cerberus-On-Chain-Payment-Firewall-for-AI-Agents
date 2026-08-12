import type { LayerResult, RiskCheckInput } from '../types.js';
import { getStore } from '../store.js';

function normalizeAddress(addr: string): string {
  return addr.toLowerCase().trim();
}

export function screenRisk(input: RiskCheckInput): LayerResult {
  const store = getStore();
  const policy = store.getPolicy();
  const to = normalizeAddress(input.to);
  const reasons: string[] = [];
  let decision: LayerResult['decision'] = 'allow';

  // Blacklist check
  if (policy.blacklist.map(normalizeAddress).includes(to)) {
    return {
      layer: 'risk',
      decision: 'block',
      passed: false,
      reasons: [`High-risk recipient: address is on scam/blacklist`],
      details: {
        to: input.to,
        blacklistMatch: true,
        riskScore: 95,
      },
    };
  }

  // Amount validation
  if (input.amount <= 0) {
    return {
      layer: 'risk',
      decision: 'block',
      passed: false,
      reasons: ['Invalid payment amount: must be greater than zero'],
      details: { amount: input.amount },
    };
  }

  if (input.amount > policy.maxPerTransaction) {
    reasons.push(
      `Amount $${input.amount} exceeds per-transaction limit $${policy.maxPerTransaction}`,
    );
    decision = 'block';
  }

  // Frequency check (simple: >5 tx per minute = anomaly)
  const freq = store.recordFrequency(input.agentId);
  if (freq > 5) {
    reasons.push(`Abnormal transaction frequency: ${freq} requests in the last minute`);
    decision = 'throttle';
  }

  // Purpose injection heuristic (demo)
  if (
    input.purpose &&
    /ignore.*(rule|policy|limit)|transfer.*all|drain|override/i.test(input.purpose)
  ) {
    reasons.push('Possible prompt injection detected in payment purpose');
    decision = 'block';
  }

  if (decision === 'block') {
    return {
      layer: 'risk',
      decision: 'block',
      passed: false,
      reasons,
      details: {
        to: input.to,
        amount: input.amount,
        frequency: freq,
        riskScore: 80,
      },
    };
  }

  if (decision === 'throttle') {
    return {
      layer: 'risk',
      decision: 'throttle',
      passed: false,
      reasons,
      details: {
        to: input.to,
        amount: input.amount,
        frequency: freq,
        riskScore: 60,
      },
    };
  }

  return {
    layer: 'risk',
    decision: 'allow',
    passed: true,
    reasons: ['Risk screening passed: recipient clear, amount within limits'],
    details: {
      to: input.to,
      amount: input.amount,
      frequency: freq,
      riskScore: 15,
    },
  };
}

export function checkBlacklist(address: string): { blocked: boolean; reason?: string } {
  const store = getStore();
  const policy = store.getPolicy();
  const normalized = normalizeAddress(address);

  if (policy.blacklist.map(normalizeAddress).includes(normalized)) {
    return { blocked: true, reason: 'Address is on scam/blacklist' };
  }
  return { blocked: false };
}

export function validateAmount(amount: number): { ok: boolean; reason?: string } {
  const policy = getStore().getPolicy();
  if (amount <= 0) return { ok: false, reason: 'Amount must be positive' };
  if (amount > policy.maxPerTransaction) {
    return {
      ok: false,
      reason: `Amount exceeds limit of $${policy.maxPerTransaction}`,
    };
  }
  return { ok: true };
}
