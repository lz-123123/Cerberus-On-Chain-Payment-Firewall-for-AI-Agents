// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IPolicy {
    function validate(address to, uint256 amount) external view returns (bool);
}

interface IERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

interface IAgentRegistry {
    function isAuthorized(bytes32 agentId, address signer) external view returns (bool);
}

/**
 * @title PaymentGateway
 * @notice Executes USDC transfers only when Policy.validate passes. Emits auditable events.
 */
contract PaymentGateway {
    IPolicy public immutable policy;
    IERC20 public immutable token;
    IAgentRegistry public immutable registry;
    mapping(bytes32 => mapping(address => uint256)) public nonces;

    event PaymentAttempt(
        bytes32 indexed agentId,
        address indexed payer,
        address indexed to,
        uint256 amount,
        bool approved,
        uint256 timestamp
    );

    event PaymentExecuted(
        bytes32 indexed agentId,
        address indexed payer,
        address indexed to,
        uint256 amount,
        uint256 timestamp
    );

    constructor(address _policy, address _token, address _registry) {
        policy = IPolicy(_policy);
        token = IERC20(_token);
        registry = IAgentRegistry(_registry);
    }

    function pay(bytes32 agentId, address to, uint256 amount) external {
        bool ok = policy.validate(to, amount);
        emit PaymentAttempt(agentId, msg.sender, to, amount, ok, block.timestamp);
        require(ok, "Policy: not allowed");
        require(token.transferFrom(msg.sender, to, amount), "PaymentGateway: transfer failed");
        emit PaymentExecuted(agentId, msg.sender, to, amount, block.timestamp);
    }

    function payByDelegate(
        bytes32 agentId,
        address payer,
        address to,
        uint256 amount,
        uint256 nonce,
        uint256 deadline,
        bytes calldata signature
    ) external {
        require(block.timestamp <= deadline, "Gateway: signature expired");
        require(nonces[agentId][payer] == nonce, "Gateway: invalid nonce");
        bytes32 digest = keccak256(abi.encodePacked(address(this), block.chainid, agentId, payer, to, amount, nonce, deadline));
        bytes32 ethHash = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest));
        require(signature.length == 65, "Gateway: invalid signature");
        bytes32 r; bytes32 s; uint8 v;
        assembly { r := calldataload(signature.offset) s := calldataload(add(signature.offset, 32)) v := byte(0, calldataload(add(signature.offset, 64))) }
        address signer = ecrecover(ethHash, v, r, s);
        require(registry.isAuthorized(agentId, signer), "Gateway: unauthorized delegate");
        nonces[agentId][payer] = nonce + 1;
        bool ok = policy.validate(to, amount);
        emit PaymentAttempt(agentId, payer, to, amount, ok, block.timestamp);
        require(ok, "Policy: not allowed");
        require(token.transferFrom(payer, to, amount), "PaymentGateway: transfer failed");
        emit PaymentExecuted(agentId, payer, to, amount, block.timestamp);
    }
}
