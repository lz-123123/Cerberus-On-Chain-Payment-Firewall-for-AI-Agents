import { NextRequest, NextResponse } from 'next/server';
import { getStore } from '@cerberus/core';

type Params = { params: Promise<{ agentId: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { agentId } = await params;
  const agent = getStore().getAgent(agentId);
  if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  const activity = getStore().getAuditLog().filter((record) => record.request.agentId === agentId);
  return NextResponse.json({ agent, activity });
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { agentId } = await params;
  const body = await req.json();
  const allowed = ['name', 'walletAddress', 'publicKey', 'active'] as const;
  const patch = Object.fromEntries(Object.entries(body).filter(([key]) => allowed.includes(key as (typeof allowed)[number])));
  const updated = getStore().updateAgent(agentId, patch);
  if (!updated) return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { agentId } = await params;
  if (!getStore().revokeAgent(agentId)) return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  return NextResponse.json({ success: true, agentId });
}
