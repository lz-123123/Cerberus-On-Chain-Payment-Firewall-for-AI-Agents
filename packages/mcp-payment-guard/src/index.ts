#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  screenRisk,
  checkBlacklist,
  validateAmount,
} from '@cerberus/core';

const server = new McpServer({
  name: 'cerberus-payment-guard',
  version: '0.1.0',
});

server.tool(
  'check_blacklist',
  'Check if a recipient address is on the scam/blacklist',
  {
    address: z.string().describe('Recipient wallet address'),
  },
  async ({ address }) => {
    const result = checkBlacklist(address);
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
    };
  },
);

server.tool(
  'validate_amount',
  'Validate payment amount against policy limits',
  {
    amount: z.number().describe('Payment amount in USD'),
  },
  async ({ amount }) => {
    const result = validateAmount(amount);
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
    };
  },
);

server.tool(
  'screen_payment',
  'Full risk screening: blacklist, amount, frequency, prompt injection heuristics',
  {
    agentId: z.string(),
    to: z.string().describe('Recipient address'),
    amount: z.number(),
    purpose: z.string().optional().describe('Payment purpose / user intent'),
  },
  async ({ agentId, to, amount, purpose }) => {
    const result = screenRisk({ agentId, to, amount, purpose });
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
