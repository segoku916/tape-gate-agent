// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @notice The TapeOut protocol contracts (TAP-02), as deployed on X Layer
 *         mainnet (chain 196). Selectors verified against the live contracts
 *         on 2026-12-02: `eval` was reproduced against the ViperX Risk
 *         Guardian processor (0xb57b56034e2dc25161e2512CfC40b24EA3bee1Fb)
 *         for boundary inputs, and the factory reads (cpuCount/bem/deployFee)
 *         were taken from the factory at 0x1f09daefa827f02cbb40967cc91b259763760761.
 */
interface ITapeOutFactory {
    /// @dev Creates a processor (ERC-721 of circuits). Post-upgrade the call
    ///      is not payable: it pulls `deployFee()` of `bem()` from the caller.
    function createCPU(
        string calldata name,
        string calldata symbol,
        string calldata story,
        uint256 supplyCap,
        uint256 mintPrice
    ) external returns (address transistors);

    function bem() external view returns (address);
    function deployFee() external view returns (uint256);
    function isCPU(address cpu) external view returns (bool);
    function cpuCount() external view returns (uint256);
    function cpuAt(uint256 i) external view returns (address);
}

interface ITapeOutProcessor {
    /// @dev Burns the caller's transistors and mints the circuit NFT.
    ///      Payable: the caller pays TAPEOUT_FEE() in the native token.
    function tapeout(bytes calldata netlist, uint32 nIn, uint32 nOut) external payable returns (uint256 id);

    /// @notice Evaluates a combinational circuit. Inputs are bit-packed
    ///         LSB-first (TAP-02 §5): bit i of the input word is circuit
    ///         input i. Output bit 0 of the returned bytes is the verdict
    ///         for a 1-output circuit.
    function eval(uint256 id, bytes calldata inputs) external view returns (bytes memory outputs);

    function circuitInfo(uint256 id) external view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount);
    function netlist(uint256 id) external view returns (bytes memory);
    function nextId() external view returns (uint256);
    function ownerOf(uint256 id) external view returns (address);
    function transistorsContract() external view returns (address);
    function TAPEOUT_FEE() external view returns (uint256);
}

/// @dev ERC-1155 gate supply of one processor. Post-upgrade `mint` is not
///      payable: it pulls mintPrice() * amount + protocolFee() of BEM().
interface ITapeOutTransistors {
    function mint(uint256 id, uint256 amount) external;
    function BEM() external view returns (address);
    function balanceOf(address account, uint256 id) external view returns (uint256);
    function mintPrice() external view returns (uint256);
    function protocolFee() external view returns (uint256);
    function supplyCap() external view returns (uint256);
    function minted() external view returns (uint256);
    function NAND() external view returns (uint256);
    function LATCH() external view returns (uint256);
}
