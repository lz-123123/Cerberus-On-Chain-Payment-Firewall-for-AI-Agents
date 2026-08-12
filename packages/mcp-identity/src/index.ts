#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { verifyIdentity, issueChallenge, getStore } from '@cerberus/core';

const server = new McpServer({
  name: 'cerberus-identity',
  version: '0.1.0',
});

server.tool(
  'verify_agent',
  'Verify AI agent identity via Challenge-Response authentication',
  {
    agentId: z.string().describe('Registered agent identifier'),
    challengeNonce: z.string().optional().describe('Nonce from issue_challenge'),
    challengeSignature: z.string().optional().describe('Agent signature of the nonce'),
  },
  async ({ agentId, challengeNonce, challengeSignature }) => {
    const result = verifyIdentity({ agentId, challengeNonce, challengeSignature });
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
    };
  },
);

server.tool(
  'issue_challenge',
  'Issue a random challenge nonce for agent authentication',
  {
    agentId: z.string().describe('Registered agent identifier'),
  },
  async ({ agentId }) => {
    const nonce = issueChallenge(agentId);
    return {
      content: [{ type: 'text', text: JSON.stringify({ agentId, nonce }, null, 2) }],
    };
  },
);

server.tool(
  'list_agents',
  'List all registered agents',
  {},
  async () => {
    const agents = getStore().getAgents();
    return {
      content: [{ type: 'text', text: JSON.stringify(agents, null, 2) }],
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
