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

/**
 * @title PaymentGateway
 * @notice Executes USDC transfers only when Policy.validate passes. Emits auditable events.
 */
contract PaymentGateway {
    IPolicy public immutable policy;
    IERC20 public immutable token;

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

    constructor(address _policy, address _token) {
        policy = IPolicy(_policy);
        token = IERC20(_token);
    }

    function pay(bytes32 agentId, address to, uint256 amount) external {
        bool ok = policy.validate(to, amount);
        emit PaymentAttempt(agentId, msg.sender, to, amount, ok, block.timestamp);
        require(ok, "Policy: not allowed");
        require(token.transferFrom(msg.sender, to, amount), "PaymentGateway: transfer failed");
        emit PaymentExecuted(agentId, msg.sender, to, amount, block.timestamp);
    }
}
