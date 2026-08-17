// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title AgentRegistry
 * @notice On-chain binding between agent IDs and wallet addresses.
 */
contract AgentRegistry {
    address public owner;
    mapping(bytes32 => address) public agentWallet;
    mapping(bytes32 => address) public agentDelegate;
    mapping(bytes32 => bool) public registered;

    event AgentRegistered(bytes32 indexed agentId, address indexed wallet);
    event AgentDelegateUpdated(bytes32 indexed agentId, address indexed delegate);

    modifier onlyOwner() {
        require(msg.sender == owner, "AgentRegistry: not owner");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function registerAgent(bytes32 agentId, address wallet) external onlyOwner {
        agentWallet[agentId] = wallet;
        registered[agentId] = true;
        emit AgentRegistered(agentId, wallet);
    }

    function setAgentDelegate(bytes32 agentId, address delegate) external {
        require(registered[agentId], "AgentRegistry: not registered");
        require(msg.sender == owner || msg.sender == agentWallet[agentId], "AgentRegistry: not wallet owner");
        agentDelegate[agentId] = delegate;
        emit AgentDelegateUpdated(agentId, delegate);
    }

    function isAuthorized(bytes32 agentId, address signer) external view returns (bool) {
        return registered[agentId] && (signer == agentWallet[agentId] || signer == agentDelegate[agentId]);
    }

    function isRegistered(bytes32 agentId) external view returns (bool) {
        return registered[agentId];
    }
}
