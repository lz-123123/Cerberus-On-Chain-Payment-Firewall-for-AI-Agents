import { NextRequest, NextResponse } from 'next/server';
import { getDemoScenarios } from '@cerberus/core';

export async function GET() {
  const scenarios = getDemoScenarios().map(({ buildRequest, ...rest }) => rest);
  return NextResponse.json(scenarios);
}
