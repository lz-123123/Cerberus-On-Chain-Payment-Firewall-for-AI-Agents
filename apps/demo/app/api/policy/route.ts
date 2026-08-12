import { NextRequest, NextResponse } from 'next/server';
import { getStore, resetStore } from '@cerberus/core';

export async function GET() {
  return NextResponse.json(getStore().getPolicy());
}

export async function PUT(req: NextRequest) {
  const body = await req.json();
  const policy = getStore().updatePolicy(body);
  return NextResponse.json(policy);
}

export async function DELETE() {
  resetStore();
  return NextResponse.json({ reset: true });
}
