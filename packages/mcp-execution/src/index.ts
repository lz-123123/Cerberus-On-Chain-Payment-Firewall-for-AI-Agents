#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  verifyExecution,
  validateOnChainPolicy,
  recordSuccessfulPayment,
  getStore,
} from '@cerberus/core';

const server = new McpServer({
  name: 'cerberus-execution',
  version: '0.1.0',
});

server.tool(
  'validate_on_chain_policy',
  'Simulate on-chain Policy.sol validate(to, amount) — returns revert reason if invalid',
  {
    to: z.string().describe('Recipient address'),
    amount: z.number().describe('Payment amount'),
  },
  async ({ to, amount }) => {
    const result = validateOnChainPolicy(to, amount);
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
    };
  },
);

server.tool(
  'verify_execution',
  'Budget sandbox + on-chain Policy check before payment execution',
  {
    agentId: z.string(),
    to: z.string(),
    amount: z.number(),
  },
  async ({ agentId, to, amount }) => {
    const result = verifyExecution({ agentId, to, amount });
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
    };
  },
);

server.tool(
  'record_payment',
  'Record a successful payment against daily/session budgets',
  {
    agentId: z.string(),
    amount: z.number(),
  },
  async ({ agentId, amount }) => {
    recordSuccessfulPayment(agentId, amount);
    const store = getStore();
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              recorded: true,
              dailySpend: store.getDailySpend(agentId),
              sessionSpend: store.getSessionSpend(agentId),
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.tool(
  'get_policy',
  'Get current spending policy configuration',
  {},
  async () => {
    const policy = getStore().getPolicy();
    return {
      content: [{ type: 'text', text: JSON.stringify(policy, null, 2) }],
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
