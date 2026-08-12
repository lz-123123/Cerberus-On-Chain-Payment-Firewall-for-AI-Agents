# Cerberus Project Guide

**Cerberus: On-Chain Payment Firewall for AI Agents**  
Tagline: *Three gates. MCP risk control. On-chain policy enforcement.*

This document covers the three-layer architecture (what each layer does and how it is implemented), how to extend APIs, current test status, and MetaMask setup for end-to-end testing.

---

## 1. Product Positioning

Cerberus is security middleware for **AI agent–initiated payments**. It ships as three parts together (not an either/or choice):

| Component | Path | Role |
|-----------|------|------|
| MCP Servers | `packages/mcp-*` | Tool interfaces for real agents (off-chain soft controls) |
| Smart Contracts | `packages/contracts` | On-chain Policy / Gateway (hard floor + verifiable events) |
| Demo Web | `apps/demo` | Hackathon demo UI at localhost:3000 |

**Pitch line:** MCP lets the agent check smartly; on-chain Policy makes rules unbypassable; events are independently verifiable.

**Important:** The demo does **not** call a live LLM agent (Claude/GPT/etc.). It uses a pre-registered demo identity `agent-shopping-001` (Shopping Agent). The web app hits the same firewall over HTTP to simulate an agent payment. MCP servers are reserved for real agent integration later.

---

## 2. Three Layers: Purpose and Implementation

Payment requests pass through the layers **in series**. If a layer fails, later layers are not evaluated.

```
Payment Request
      │
      ▼
┌──────────────────────────────────────┐
│ Layer 1 Identity                     │  mcp-identity
│ Who is paying? Can they prove it?    │
├──────────────────────────────────────┤
│ Layer 2 Risk Control                 │  mcp-payment-guard
│ Does this request look risky?        │
├──────────────────────────────────────┤
│ Layer 3 Execution + On-chain Policy  │  mcp-execution + Policy.sol
│ Do budgets and on-chain rules allow? │
└──────────────────────────────────────┘
      │
      ▼
 Approved → (optional) wallet approve + PaymentGateway.pay
 Blocked  → Audit Log
```

### 2.1 Layer 1 — Identity

**Responsibilities**

- Confirm the payer is a registered, active agent
- Challenge-Response: issue a nonce, verify a signature, reduce spoofing / replay risk

**Implementation**

| Piece | Location |
|-------|----------|
| Core logic | `packages/core/src/layers/identity.ts` → `verifyIdentity` |
| Off-chain registry | In-memory `agents` in `packages/core/src/store.ts` |
| MCP | `packages/mcp-identity`: `verify_agent` / `issue_challenge` / `list_agents` |
| On-chain (deployed; demo identity layer does not yet require a chain read) | `AgentRegistry.sol`; core already has `isAgentRegisteredOnChain()` |

**Default demo agent**

| Field | Value |
|-------|-------|
| agentId | `agent-shopping-001` |
| name | Shopping Agent |
| On-chain bytes32 | `ethers.id('agent-shopping-001')` ≡ `keccak256(stringToBytes(...))` |

**Blocks:** forged agentId, missing challenge, invalid signature.

---

### 2.2 Layer 2 — Risk Control

**Responsibilities (off-chain fast screen)**

- **Blacklist:** is the recipient a known scam address?
- **Amount:** over `maxPerTransaction`? (editable on the demo page)
- **Frequency:** too many requests in a short window → throttle
- **Prompt-injection heuristics:** `purpose` matches patterns like ignore rules / drain

**Implementation**

| Piece | Location |
|-------|----------|
| Core logic | `packages/core/src/layers/risk.ts` → `screenRisk` |
| Blacklist data | `CerberusStore.blacklist` (**off-chain**, not a contract) |
| MCP | `packages/mcp-payment-guard`: `check_blacklist` / `validate_amount` / `screen_payment` |

**Where does the blacklist come from?**

- **Current demo: not empty, and not an external intel API.**
- One hard-coded demo scam address: `0xDeadDeaddEadDeaddEadDeaddEadDeaddEadDEAD` (`DEMO_ADDRESSES.scam`).
- Product narrative: maintained by the **risk operator / Cerberus backend**; agents may **query** via MCP but cannot edit the list.
- Visible via `GET /api/policy` → `blacklist`.

**Trade-offs (for demos / judging)**

| Pros | Cons |
|------|------|
| Fast, no gas, easy to update | Bypassed if someone calls the gateway without MCP |
| Heuristics / threat feeds possible | Not independently verifiable on-chain like the whitelist |

---

### 2.3 Layer 3 — Execution (on-chain Policy)

**Responsibilities**

1. **Budget sandbox (off-chain):** daily `maxDaily`, session `maxSession`
2. **Read on-chain Policy (hard floor):** `Policy.validateWithReason(to, amount)`
   - Recipient on **whitelist**?
   - Amount ≤ on-chain `maxPerTx`?
3. **Write settlement (optional):** after firewall approval, user wallet signs `approve` + `PaymentGateway.pay`

**Implementation**

| Piece | Location |
|-------|----------|
| Core logic | `packages/core/src/layers/execution.ts` |
| Chain client | `packages/core/src/chain/client.ts` → `validateOnChainPolicyAsync` |
| Dual path | `verifyExecution` (sync, MCP) / `verifyExecutionAsync` (demo, real RPC reads) |
| MCP | `packages/mcp-execution` |
| Contracts | `Policy.sol`, `PaymentGateway.sol`, `MockUSDC.sol` |
| Wallet write UI | `apps/demo/components/OnChainPay.tsx` |

**Where does the whitelist come from?**

- Stored on-chain in `Policy.whitelist` (`mapping(address => bool)`).
- Seeded at **deploy** by the contract **owner** via `setWhitelist` (e.g. `0x1111…1111`, `0x2222…2222`).
- **Not** the payment itself: configuring the whitelist ≠ transferring funds.
- Agents **cannot** add merchants; only the owner (fund controller) can.

**Whitelist config vs real payment (keep these distinct)**

```
1) Deploy contracts
2) Owner calls setWhitelist / setMaxPerTx     ← config tx, no funds move
3) Agent request → three-layer checks (readContract) ← view, no gas
4) After pass: MetaMask approve + Gateway.pay ← settlement, funds move
```

---

## 3. Contracts

| Contract | Role |
|----------|------|
| `Policy.sol` | Whitelist + `maxPerTx`; `validate` / `validateWithReason` |
| `PaymentGateway.sol` | `pay(agentId, to, amount)`: re-check Policy → `transferFrom` → emit events |
| `AgentRegistry.sol` | `registerAgent` / `isRegistered` (bytes32 agentId → wallet) |
| `MockUSDC.sol` | Test stablecoin with 6 decimals |

**Events (independently verifiable)**

- `PaymentAttempt(agentId, payer, to, amount, approved, timestamp)`
- `PaymentExecuted(agentId, payer, to, amount, timestamp)`

**agentId hash convention**

- Hardhat: `ethers.id('agent-shopping-001')`
- Frontend / core: `keccak256(stringToBytes('agent-shopping-001'))`
- These must match (verified equal).

---

## 4. Five Demo Scenarios

| # | Scenario ID | Capability shown | Expected |
|---|-------------|------------------|----------|
| 1 | `identity-block` | Forged agent → Layer 1 block | blocked @ identity |
| 2 | `risk-block` | Blacklist + prompt injection → Layer 2 | blocked @ risk |
| 3 | `execution-block` | Non-whitelisted payee → Layer 3 on-chain Policy | blocked @ execution |
| 4 | `normal-payment` | Clean payment, all layers pass | approved |
| 5 | `amount-limit-block` | Amount over per-tx limit → Layer 2 | blocked @ risk |

Scenario 5 amount = current `maxPerTransaction + 25` (tracks the editable Active Policy limit).

UI copy is **English only**. Active Policy can edit Max/tx, Daily, and Session (Layer 2 applies immediately; on-chain `maxPerTx` remains the deploy-time hard floor, default $50).

---

## 5. HTTP APIs (Demo) and How to Extend Them

Base URL: `http://localhost:3000`

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/chain` | On-chain flag, chainId, contract addresses |
| `GET` | `/api/policy` | Current policy (whitelist / blacklist / limits) |
| `PUT` | `/api/policy` | Update limits (partial body) |
| `DELETE` | `/api/policy` | Reset demo store |
| `GET` | `/api/scenarios` | Scenario metadata |
| `GET` | `/api/evaluate?scenario=<id>` | Run a named scenario |
| `POST` | `/api/evaluate` | Custom `PaymentRequest` JSON |
| `GET` | `/api/audit` | Audit log |
| `GET` | `/api/agents` | Registered agents |

### 5.1 Extending interfaces

1. **Prefer changing business rules in `packages/core`** (`layers/*`, `store.ts`, `firewall.ts`). MCP and Demo APIs both depend on core—avoid UI-only divergence.
2. **Add an MCP tool:** register with `server.tool(...)` in the matching `packages/mcp-*/src/index.ts`; use Zod for params.
3. **Add a Demo API:** new Route Handler under `apps/demo/app/api/<name>/route.ts`, importing from `@cerberus/core`.
4. **Change on-chain rules:** edit `packages/contracts/contracts/*.sol` → `npm run compile` → redeploy (`deploy:local` / `deploy:base-sepolia`). Restarting the Hardhat node wipes state; you must redeploy.
5. **Change ABI usage:** update `packages/core/src/chain/abis.ts` and the ABIs used by `OnChainPay`.
6. **Wire a real agent:** point Cursor / Claude Desktop (etc.) at the MCP stdio servers. Demo HTTP is for exhibition; the LLM need not call the Next API.
7. **On-chain identity:** call existing `isAgentRegisteredOnChain(agentId)` from `verifyIdentity` to harden Layer 1.
8. **Production blacklist:** replace the hard-coded store entry with a DB / threat-intel API; optional admin `PUT` (a dedicated blacklist API is unnecessary for the hackathon—`/api/policy` is enough).

### 5.2 MCP tools

```bash
npm run mcp:identity    # Layer 1
npm run mcp:guard       # Layer 2
npm run mcp:execution   # Layer 3
```

| Server | Tools |
|--------|--------|
| mcp-identity | `verify_agent`, `issue_challenge`, `list_agents` |
| mcp-payment-guard | `check_blacklist`, `validate_amount`, `screen_payment` |
| mcp-execution | `validate_on_chain_policy`, `verify_execution`, `record_payment`, `get_policy` |

Note: MCP currently mostly uses **sync** `verifyExecution` (simulated Policy). The Demo web uses **async** real chain reads.

---

## 6. Repository Layout

```
cerberus/
├── apps/demo/                 # Next.js demo + wagmi
│   ├── app/api/               # REST API
│   ├── components/            # ChainStatusBadge, OnChainPay, ...
│   └── .env.example           # Env template (.env.local written by deploy)
├── packages/
│   ├── core/                  # Three-layer firewall + viem client
│   ├── mcp-identity/
│   ├── mcp-payment-guard/
│   ├── mcp-execution/
│   └── contracts/             # Solidity + Hardhat + deploy/smoke
├── docs/PROJECT_GUIDE.md      # This file
├── package.json               # Workspace scripts
└── README.md                  # Quick start
```

---

## 7. Modes

### 7.1 Simulated (default)

- No `apps/demo/.env.local`, or `NEXT_PUBLIC_ONCHAIN_ENABLED≠true`
- Badge: **⚡ Simulated**
- Layer 3 uses an in-memory whitelist; no RPC

### 7.2 On-chain

Deploy writes `apps/demo/.env.local`, for example:

```env
NEXT_PUBLIC_CHAIN_ID=31337
NEXT_PUBLIC_RPC_URL=http://127.0.0.1:8545
NEXT_PUBLIC_MOCK_USDC_ADDRESS=0x...
NEXT_PUBLIC_POLICY_ADDRESS=0x...
NEXT_PUBLIC_GATEWAY_ADDRESS=0x...
NEXT_PUBLIC_REGISTRY_ADDRESS=0x...
NEXT_PUBLIC_ONCHAIN_ENABLED=true
```

Badge: **⛓️ On-chain**. `.env.local` is gitignored—never commit private keys.

| Call | Who | Gas |
|------|-----|-----|
| `Policy.validateWithReason` | Backend viem `readContract` | None |
| `MockUSDC.approve` + `Gateway.pay` | Frontend wagmi + MetaMask | Yes |

---

## 8. Test Status

Verified locally (Hardhat + Demo APIs):

| Item | How | Result |
|------|-----|--------|
| Contract compile | `npm run compile` | Pass |
| Local deploy | `npm run deploy:local` | Writes `.env.local` + address JSON |
| agentId hash match | viem vs ethers.id | Match |
| Policy read | smoke + `/api/evaluate` | Whitelist allow / non-whitelist deny |
| On-chain pay | `npm run smoke-pay --workspace=@cerberus/contracts` | approve + pay succeed |
| Five firewall scenarios | `GET /api/evaluate?scenario=...` | Scenarios 1–5 behave as expected |
| Editable per-tx limit | `PUT /api/policy` then scenario 5 | Blocks at new limit |
| MetaMask write path | Demo `OnChainPay` UI | **Manual browser steps** (see below) |
| Base Sepolia | `deploy:base-sepolia` | Needs your key + test ETH; code path ready |

**Known automation gap:** no full CI e2e or contract unit-test suite yet; primary coverage is Hardhat smoke + Demo API manual checks.

---

## 9. Pre-Test Setup

### 9.1 Common

1. Node.js ≥ 18
2. From repo root: `npm install`
3. (Optional) `npm run build --workspace=@cerberus/core`
4. (Optional) `npm run compile --workspace=@cerberus/contracts`

### 9.2 Firewall only (no wallet)

```bash
npm run demo
```

Open http://localhost:3000 and run the five scenarios. Simulated mode is enough for Layers 1/2 and simulated Layer 3.

### 9.3 Start local chain, deploy, and demo (before MetaMask)

Open **three terminals** in the repo root.

**Terminal 1 — local Hardhat chain (keep running)**

```bash
npm run node
```

Leave this process up. Restarting it **wipes** all contracts and balances; you must redeploy afterward.

**Terminal 2 — deploy contracts**

```bash
npm run deploy:local
```

This should:

- Deploy `MockUSDC`, `Policy`, `PaymentGateway`, `AgentRegistry`
- Whitelist demo merchants `0x1111…1111` and `0x2222…2222`
- Mint mUSDC to Hardhat accounts
- Register `agent-shopping-001`
- Write `apps/demo/.env.local` with `NEXT_PUBLIC_ONCHAIN_ENABLED=true`

**Terminal 3 — demo web**

```bash
npm run demo
```

Open http://localhost:3000. The badge should show **⛓️ On-chain**. If it still says Simulated, confirm `.env.local` exists and restart the demo server.

---

## 10. Complete MetaMask guide (connect wallet + add network)

This section is the full walkthrough for linking MetaMask to the local Cerberus stack (or Base Sepolia).

### 10.1 Install MetaMask

1. Install the [MetaMask](https://metamask.io/) browser extension (Chrome / Edge / Brave / Firefox).
2. Create a new wallet **or** use a throwaway account for demos.
3. **Do not** use an account that holds real mainnet funds for local testing.

### 10.2 Add the Local Hardhat network

1. Open MetaMask → click the network dropdown at the top → **Add a custom network** (or **Settings → Networks → Add network → Add a network manually**).
2. Fill in exactly:

| Field | Value |
|-------|-------|
| Network name | `Localhost 8545` |
| Default RPC URL | `http://127.0.0.1:8545` |
| Chain ID | `31337` |
| Currency symbol | `ETH` |
| Block explorer URL | *(leave empty)* |

3. Save, then switch MetaMask to **Localhost 8545**.

**Notes**

- `npm run node` must already be running, or MetaMask will show “could not fetch chain ID” / RPC errors.
- If you previously added Localhost with a wrong chain ID, edit or delete that network and re-add it with `31337`.

### 10.3 Import Hardhat Account #0 (funded demo account)

Deploy mints mUSDC and test ETH to Hardhat’s first account. Import it into MetaMask:

1. MetaMask → account menu (circle avatar) → **Add account or hardware wallet** → **Import account** (wording may vary by version).
2. Paste this **private key** (Hardhat default Account #0 — public knowledge, local-only):

```
0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
```

3. Confirm. The address should be:

```
0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
```

4. On **Localhost 8545** you should see test ETH. mUSDC is an ERC-20; it may not show until you add the token (optional):

| Field | Value |
|-------|-------|
| Token contract address | Copy `NEXT_PUBLIC_MOCK_USDC_ADDRESS` from `apps/demo/.env.local` (after deploy) |
| Symbol | `mUSDC` |
| Decimals | `6` |

> **Security:** This key is only for local Hardhat. Never use it on mainnet or Base mainnet. Never commit real keys.

### 10.4 Connect MetaMask to the Cerberus demo

1. Ensure Terminals 1–3 from §9.3 are running and the badge is **⛓️ On-chain**.
2. Open http://localhost:3000 in the **same browser** where MetaMask is installed.
3. Run scenario **4 · Successful Payment** and wait until all three layers pass.
4. In **Execute On-Chain Payment**:
   - Click **Connect Wallet (Local Hardhat)**
   - Approve the MetaMask connection popup
   - If you see “wrong network”, click **Switch to Local Hardhat** and approve the switch
5. Confirm the UI shows your address (`0xf39F…2266`) and `chain 31337`.

### 10.5 Approve & pay on-chain

1. Click **Approve & Pay $25 on-chain**.
2. MetaMask popup **#1** — `MockUSDC.approve(PaymentGateway, amount)` → **Confirm**.
3. MetaMask popup **#2** — `PaymentGateway.pay(agentId, to, amount)` → **Confirm**.
4. The demo shows success and a local tx hash (no public explorer on Hardhat).

What happens under the hood:

1. Firewall already approved the request (including on-chain `Policy.validate` read).
2. Your wallet signs the ERC-20 allowance.
3. `PaymentGateway.pay` re-checks Policy on-chain, transfers mUSDC, emits `PaymentAttempt` / `PaymentExecuted`.

### 10.6 Base Sepolia (optional public testnet)

Use this when you want a public explorer link for judges.

**A. Add Base Sepolia in MetaMask**

| Field | Value |
|-------|-------|
| Network name | `Base Sepolia` |
| RPC URL | `https://sepolia.base.org` |
| Chain ID | `84532` |
| Currency symbol | `ETH` |
| Block explorer | `https://sepolia.basescan.org` |

(Or use MetaMask’s built-in network list if Base Sepolia is available.)

**B. Fund the deployer / payer wallet**

1. Switch MetaMask to Base Sepolia.
2. Get test ETH from a Base Sepolia faucet.
3. Export / copy the account private key you will use to deploy (**never commit it**).

**C. Deploy**

```powershell
# PowerShell (Windows)
$env:PRIVATE_KEY="0xyour_private_key"
npm run deploy:base-sepolia
npm run demo
```

```bash
# bash / macOS / Linux
PRIVATE_KEY=0xyour_private_key npm run deploy:base-sepolia
npm run demo
```

Deploy rewrites `apps/demo/.env.local` to chainId `84532` and the new contract addresses. Restart the demo after deploy.

**D. Pay on Base Sepolia**

1. MetaMask → Base Sepolia.
2. Connect wallet on the demo → Approve & Pay.
3. Open the BaseScan link shown after success to view events.

### 10.7 Troubleshooting

| Symptom | Fix |
|---------|-----|
| Badge still **Simulated** | Missing/invalid `.env.local`; rerun `deploy:local` and restart `npm run demo` |
| MetaMask RPC error / cannot fetch chain ID | `npm run node` not running, or wrong RPC URL |
| Wrong network in UI | Switch MetaMask to Localhost `31337` or Base Sepolia `84532` |
| `approve` / `pay` reverts after Hardhat restart | Chain state was wiped — run `deploy:local` again |
| Insufficient mUSDC / ETH | Import Account #0; or redeploy to remint |
| Connect button does nothing | Use a MetaMask-enabled browser; refresh; disable conflicting wallet extensions |
| Site cannot reach contracts | Confirm `NEXT_PUBLIC_RPC_URL` matches a live node (`http://127.0.0.1:8545` locally) |

### 10.8 CLI alternative (no MetaMask)

```bash
npm run smoke-pay --workspace=@cerberus/contracts
```

Uses a Hardhat signer for approve + pay. Good for verifying contracts without the browser.

---

## 11. Command Cheatsheet

```bash
npm install
npm run demo                          # Demo web
npm run node                          # Hardhat local chain
npm run deploy:local                  # Deploy to localhost
npm run deploy:base-sepolia           # Deploy to Base Sepolia
npm run compile                       # Compile contracts
npm run build --workspace=@cerberus/core
npm run smoke-pay --workspace=@cerberus/contracts
npm run mcp:identity | mcp:guard | mcp:execution
```

---

## 12. Security and Scope

- Local / testnet demo only—not production
- Do not commit `.env.local` or real `PRIVATE_KEY` values
- Hardhat default keys are public; local use only
- Demo challenge signatures are simplified (not production crypto)
- Blacklist is a hard-coded demo entry, not live threat intel

---

## 13. Optional Next Steps

1. Wire Layer 1 to `AgentRegistry.isRegistered` on-chain
2. Show blacklist addresses on the demo page (already in `/api/policy`)
3. Owner wallet UX for `setWhitelist` / `setMaxPerTx` (“user authorizes merchants”)
4. Real agent path: MCP in a client → firewall → wallet
5. Hardhat unit tests + light e2e
6. Short demo video for submissions (five scenarios + MetaMask pay)

---

*Keep this guide in sync with the repo. When deploy addresses or scenarios change, update this file and the README.*
