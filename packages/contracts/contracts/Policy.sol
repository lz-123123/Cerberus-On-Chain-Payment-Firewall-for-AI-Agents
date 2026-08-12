// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title Policy
 * @notice On-chain spending rules — the hard baseline Cerberus enforces before payment.
 */
contract Policy {
    address public owner;
    mapping(address => bool) public whitelist;
    uint256 public maxPerTx;

    event WhitelistUpdated(address indexed recipient, bool allowed);
    event MaxPerTxUpdated(uint256 maxPerTx);

    modifier onlyOwner() {
        require(msg.sender == owner, "Policy: not owner");
        _;
    }

    constructor(uint256 _maxPerTx) {
        owner = msg.sender;
        maxPerTx = _maxPerTx;
    }

    function setMaxPerTx(uint256 _maxPerTx) external onlyOwner {
        maxPerTx = _maxPerTx;
        emit MaxPerTxUpdated(_maxPerTx);
    }

    function setWhitelist(address recipient, bool allowed) external onlyOwner {
        whitelist[recipient] = allowed;
        emit WhitelistUpdated(recipient, allowed);
    }

    function validate(address to, uint256 amount) external view returns (bool) {
        if (!whitelist[to]) return false;
        if (amount == 0 || amount > maxPerTx) return false;
        return true;
    }

    function validateWithReason(
        address to,
        uint256 amount
    ) external view returns (bool ok, string memory reason) {
        if (!whitelist[to]) {
            return (false, "On-chain Policy revert: recipient not on whitelist");
        }
        if (amount == 0) {
            return (false, "On-chain Policy revert: zero amount");
        }
        if (amount > maxPerTx) {
            return (false, "On-chain Policy revert: exceeds maxPerTransaction");
        }
        return (true, "");
    }
}
