# Cerberus Agent Registry 与 Delegated Payment 指南

本文记录 2026-08-17 对 Cerberus Demo 新增的页面、接口、合约能力，以及 Agent 注册、钱包绑定和委托支付流程。

## 决赛演示路径（当前默认）

现场默认不要走委托支付。稳妥顺序：

1. **Overview** 五个场景（假身份 → 风控 → 非白名单 → 成功付款 → 超限额可选）
2. 场景 4 通过后，MetaMask 调用 `approve` + **`PaymentGateway.pay()`**（两步确认）
3. 有余量时：Agent Registry **Suspend** 一次，或扫一眼 Audit Log
4. 评委追问「能不能加商家」：切到 **Policy Center**，用 owner 钱包点 **Authorize merchant on-chain**（默认 `0x5555…5555`，不要授权 `0x3333…`）

不要现场做：绑定 Delegate、注册新 Agent 再点链上付款、讲解 nonce / deadline。  
`payByDelegate` 仍在合约中，属于后续能力，见下文 Mode B。

## 1. 今日新增能力概览

### 页面

- **Overview**：支付场景、三层防火墙结果和安全指标
- **Custom Payment**：支持从 Agent Registry 下拉选择 Agent
- **Agent Registry**：查看 Agent、注册 Agent、查看详情、暂停/激活 Agent、绑定 Delegate 钱包
- **Policy Center**：查看预算、风险控制和链上白名单
- **Audit Log**：查看支付审计记录和逐层 Trace

### Agent Registry 功能

- Agent 列表来自内存 Store 的动态数据
- 新增 Agent 注册表单
- 支持 Agent 详情视图
- 支持 Suspend / Activate
- 支持查看 Agent 已批准金额和审计事件数量
- 支持绑定链上 Delegate 钱包（合约已实现；**Demo 页面已隐藏绑定表单**，避免决赛误点）
- Agent 状态会影响 Layer 1 Identity 验证

### Custom Payment 改进

- `agentId` 不再手动输入
- 改为从 `/api/agents` 动态读取的下拉框
- 已暂停 Agent 会显示 `SUSPENDED`
- 选择暂停 Agent 后，身份层会阻止支付

### 链上委托支付

- `AgentRegistry` 增加 Delegate 绑定
- `AgentRegistry.isAuthorized(agentId, signer)` 校验 owner/delegate
- `PaymentGateway.payByDelegate(...)` 支持签名委托支付
- 增加 nonce 防重放
- 增加 deadline 防过期
- 支持用户钱包作为 payer，由 Gateway 从用户钱包扣除 mUSDC

## 2. 页面与接口

基础地址：

```text
http://localhost:3000
```

### Agent 接口

#### 获取 Agent 列表

```http
GET /api/agents
```

返回当前内存 Store 中的所有 Agent。

#### 注册 Agent

```http
POST /api/agents
Content-Type: application/json
```

请求示例：

```json
{
  "agentId": "agent-research-002",
  "name": "Research Agent",
  "walletAddress": "0x5555555555555555555555555555555555555555",
  "publicKey": "ed25519:demo-key"
}
```

必填字段：`agentId`、`name`、`walletAddress`。

#### 获取 Agent 详情

```http
GET /api/agents/:agentId
```

返回：

- Agent 信息
- 该 Agent 的审计活动

#### 更新 Agent

```http
PUT /api/agents/:agentId
Content-Type: application/json
```

支持更新：

- `name`
- `walletAddress`
- `publicKey`
- `active`

暂停 Agent：

```json
{
  "active": false
}
```

激活 Agent：

```json
{
  "active": true
}
```

#### 删除 Agent

```http
DELETE /api/agents/:agentId
```

### 防火墙接口

```http
GET  /api/scenarios
GET  /api/evaluate?scenario=normal-payment
POST /api/evaluate
GET  /api/audit
```

### 策略接口

```http
GET    /api/policy
PUT    /api/policy
DELETE /api/policy
```

### 链状态接口

```http
GET /api/chain
```

返回：

- `onChainEnabled`
- `chainId`
- RPC 地址
- Policy 地址
- PaymentGateway 地址
- AgentRegistry 地址
- MockUSDC 地址

## 3. Agent 注册流程

当前 Demo 的注册流程如下：

```text
输入 Agent ID / 名称 / 钱包地址
          ↓
POST /api/agents
          ↓
写入内存 Agent Store
          ↓
Agent 出现在 Agent Registry
          ↓
可查看详情、暂停或激活
```

当前页面注册主要用于 Demo 展示，属于 off-chain 注册。真正生产流程应该增加钱包签名和链上注册交易。

## 4. Mode B：用户控制钱包，Agent 使用委托权限

目标关系：

```text
用户钱包
  ├── 持有资金
  ├── 配置 Agent Delegate
  └── 授权 PaymentGateway 扣款

Agent Delegate
  └── 对支付请求提供签名

PaymentGateway
  ├── 验证签名
  ├── 检查 nonce / deadline
  ├── 检查链上 Policy
  └── 从用户钱包 transferFrom
```

### 当前链上流程

1. 部署 `AgentRegistry`。
2. 注册 `agent-shopping-001` 和用户钱包。
3. 用户在 Agent Registry 页面输入 Delegate 地址。
4. 用户钱包调用：

   ```solidity
   setAgentDelegate(agentId, delegate)
   ```

5. Gateway 在 `payByDelegate` 中验证签名者是否为 owner 或 delegate。
6. Gateway 验证 nonce 和 deadline。
7. Gateway 再读取 `Policy.validate(to, amount)`。
8. 验证通过后，从用户钱包扣除 mUSDC 并支付给商户。

### 当前 Demo 的签名说明

为了保证本地 Demo 可以直接运行，当前前端使用已连接的用户钱包进行授权签名。合约同时允许 Agent owner 或 Delegate 作为授权签名者。

因此当前 Demo 已经验证了：

- 用户钱包是资金 payer
- Gateway 使用 `payByDelegate`
- 签名有 nonce 和 deadline
- 链上 Policy 仍然是硬底线

严格的“Account #1 Delegate 签名、Account #0 用户钱包扣款”还需要前端同时管理两个独立钱包连接，属于下一阶段增强。

## 5. 本地链完整测试流程

### 启动链

```powershell
npm run node
```

保持终端运行。

### 部署合约

```powershell
npm run deploy:local
```

部署脚本会自动：

- 部署 MockUSDC
- 部署 Policy
- 部署 AgentRegistry
- 部署 PaymentGateway
- 配置白名单商户
- 铸造测试 mUSDC
- 注册默认 Agent
- 写入 `apps/demo/.env.local`

### 启动 Demo

```powershell
npm run demo
```

### MetaMask 配置

```text
Network name: Localhost 8545
RPC URL: http://127.0.0.1:8545
Chain ID: 31337
Currency: ETH
```

导入本地用户账户：

```text
Private key:
0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
```

### 绑定 Delegate（非决赛默认，页面已隐藏表单）

Demo 页面不再提供 Bind Delegate，避免现场误点。合约仍有 `setAgentDelegate`。若本地要用脚本绑定，请直接对 `AgentRegistry` 发交易，而不是走 UI。

本地 Hardhat Account #1：

```text
0x70997970C51812dc3A010C7d01b50e0d17dc79C8
```

### 执行支付（决赛默认）

1. 打开 `Overview`。
2. 运行 **4 · Successful Payment**。
3. 等待三层防火墙通过。
4. 点击 `Approve & Pay ... on-chain`。
5. 确认 mUSDC `approve`。
6. 确认 `PaymentGateway.pay()`。
7. 在 Audit Log 查看交易和各层检查结果。

`payByDelegate` 的双钱包流程仍需单独接两个账户，不作为现场默认按钮。

## 6. Base Sepolia 测试网流程

使用专用测试钱包，准备 Base Sepolia 测试 ETH。

```powershell
$env:PRIVATE_KEY="0x你的测试钱包私钥"
$env:RPC_URL="https://sepolia.base.org"
npm run deploy:base-sepolia
npm run demo
```

MetaMask：

```text
Network name: Base Sepolia
RPC URL: https://sepolia.base.org
Chain ID: 84532
Currency: ETH
Explorer: https://sepolia.basescan.org
```

部署后查看：

```text
apps/demo/.env.local
apps/demo/public/deployed-addresses.json
```

注意：项目中的 `MockUSDC` 是测试代币，不是真实 USDC。

## 7. 生产化前仍需完成的工作

- 使用 EIP-712 验证真实 Agent 签名
- nonce 绑定 agentId、chainId 和 deadline
- Delegate 与 payer 分离的双钱包前端流程
- AgentRegistry 的链上注册页面
- Agent 状态与链上状态同步
- Agent 独立预算和收款方权限
- 使用数据库替代内存 Store
- 使用 KMS、HSM、MPC 或 Session Key 保存 Agent 密钥
- 增加 Registrar / Risk Operator / Auditor 角色权限

当前项目适合本地链和测试网演示，不应直接用于生产资金。
