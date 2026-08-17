import { NextRequest, NextResponse } from 'next/server';
import { getStore, type AgentRecord } from '@cerberus/core';

export async function GET() {
  return NextResponse.json(getStore().getAgents());
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  if (!body.agentId || !body.name || !body.walletAddress) {
    return NextResponse.json({ error: 'agentId, name and walletAddress are required' }, { status: 400 });
  }
  if (getStore().getAgent(body.agentId)) {
    return NextResponse.json({ error: 'Agent already exists' }, { status: 409 });
  }
  const agent: AgentRecord = {
    agentId: String(body.agentId),
    name: String(body.name),
    walletAddress: String(body.walletAddress),
    publicKey: String(body.publicKey ?? `demo-pubkey-${body.agentId}`),
    active: true,
    registeredAt: new Date().toISOString(),
  };
  return NextResponse.json(getStore().registerAgent(agent), { status: 201 });
}
