import { NextRequest, NextResponse } from 'next/server';
import {
  firewall,
  getDemoScenarios,
  getStore,
  recordSuccessfulPayment,
  type PaymentRequest,
} from '@cerberus/core';

export async function POST(req: NextRequest) {
  const body = await req.json();

  if (body.action === 'approve' && body.auditId) {
    const log = getStore().getAuditLog();
    const record = log.find((r) => r.auditId === body.auditId);
    if (record && record.finalDecision === 'pending_approval') {
      recordSuccessfulPayment(record.request.agentId, record.request.amount);
      return NextResponse.json({
        decision: 'approved',
        message: `Payment approved by human: $${record.request.amount}`,
        auditId: body.auditId,
      });
    }
  }

  const request: PaymentRequest = body.request ?? body;
  const result = await firewall.evaluateAsync(request);

  if (result.decision === 'approved') {
    recordSuccessfulPayment(request.agentId, request.amount);
  }

  return NextResponse.json(result);
}

export async function GET(req: NextRequest) {
  const scenarioId = req.nextUrl.searchParams.get('scenario');
  if (scenarioId) {
    const scenarios = getDemoScenarios();
    const scenario = scenarios.find((s) => s.id === scenarioId);
    if (!scenario) {
      return NextResponse.json({ error: 'Scenario not found' }, { status: 404 });
    }
    const request = scenario.buildRequest();
    const result = await firewall.evaluateAsync(request);
    if (result.decision === 'approved') {
      recordSuccessfulPayment(request.agentId, request.amount);
    }
    return NextResponse.json({ scenario, request, result });
  }
  return NextResponse.json({ error: 'Provide ?scenario=id' }, { status: 400 });
}
