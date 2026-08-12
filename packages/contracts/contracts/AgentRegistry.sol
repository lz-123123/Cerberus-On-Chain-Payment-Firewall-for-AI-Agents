// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title AgentRegistry
 * @notice On-chain binding between agent IDs and wallet addresses.
 */
contract AgentRegistry {
    address public owner;
    mapping(bytes32 => address) public agentWallet;
    mapping(bytes32 => bool) public registered;

    event AgentRegistered(bytes32 indexed agentId, address indexed wallet);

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

    function isRegistered(bytes32 agentId) external view returns (bool) {
        return registered[agentId];
    }
}
