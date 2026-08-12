import { NextResponse } from 'next/server';
import { getStore } from '@cerberus/core';

export async function GET() {
  return NextResponse.json(getStore().getAuditLog());
}
