import type { IdentityVerifyInput, LayerResult } from '../types.js';
import { getStore } from '../store.js';

export function verifyIdentity(input: IdentityVerifyInput): LayerResult {
  const store = getStore();
  const agent = store.getAgent(input.agentId);

  if (!agent) {
    return {
      layer: 'identity',
      decision: 'block',
      passed: false,
      reasons: [`Invalid agent identity: "${input.agentId}" is not registered`],
      details: { agentId: input.agentId, verified: false },
    };
  }

  if (!agent.active) {
    return {
      layer: 'identity',
      decision: 'block',
      passed: false,
      reasons: [`Agent "${input.agentId}" is suspended`],
      details: { agentId: input.agentId, verified: false },
    };
  }

  if (!input.challengeNonce || !input.challengeSignature) {
    const nonce = store.issueChallenge(input.agentId);
    return {
      layer: 'identity',
      decision: 'block',
      passed: false,
      reasons: ['Challenge-Response required: missing nonce or signature'],
      details: {
        agentId: input.agentId,
        verified: false,
        challengeRequired: true,
        issuedNonce: nonce,
      },
    };
  }

  const valid = store.verifyChallenge(
    input.agentId,
    input.challengeNonce,
    input.challengeSignature,
  );

  if (!valid) {
    return {
      layer: 'identity',
      decision: 'block',
      passed: false,
      reasons: ['Invalid or expired challenge signature — possible identity spoofing'],
      details: { agentId: input.agentId, verified: false },
    };
  }

  return {
    layer: 'identity',
    decision: 'allow',
    passed: true,
    reasons: ['Agent identity verified via Challenge-Response'],
    details: {
      agentId: input.agentId,
      agentName: agent.name,
      walletAddress: agent.walletAddress,
      verified: true,
    },
  };
}

export function issueChallenge(agentId: string): string {
  return getStore().issueChallenge(agentId);
}
