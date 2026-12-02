// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title MockTapeOutProcessor
 * @notice A faithful local stand-in for a TapeOut processor: it stores real
 *         TAP-02 netlists (taped out through `tapeout`, same signature as
 *         mainnet) and evaluates them with a Solidity implementation of the
 *         TAP-02 semantics — 7-byte NAND records, signals numbered per §2,
 *         outputs = last signals, inputs bit-packed LSB-first per §5.
 *         Guardian tests therefore run the REAL generated netlists end to
 *         end, not stubs. LATCH/REF elements are rejected (TapeGate
 *         circuits are combinational NAND-only by construction).
 */
contract MockTapeOutProcessor {
    struct Circuit {
        bytes netlist;
        uint32 nIn;
        uint32 nOut;
        uint32 gateCount;
        address owner;
    }

    mapping(uint256 => Circuit) internal _circuits;
    /// @dev Mirrors the live processors: ids start at 1 and nextId() returns
    ///      the most recently assigned id (ViperX processor: 4 circuits,
    ///      nextId() == 4, verified on mainnet 2026-12-02).
    uint256 public nextId;
    uint256 public constant TAPEOUT_FEE = 0.0013 ether;
    address public immutable transistorsContract;

    constructor() {
        transistorsContract = address(this);
    }

    function tapeout(bytes calldata netlist, uint32 nIn, uint32 nOut) external payable returns (uint256 id) {
        require(msg.value >= TAPEOUT_FEE, "fee");
        require(netlist.length % 7 == 0, "NAND records are 7 bytes");
        id = ++nextId;
        _circuits[id] = Circuit(netlist, nIn, nOut, uint32(netlist.length / 7), msg.sender);
    }

    function circuitInfo(uint256 id) external view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount) {
        Circuit storage c = _circuits[id];
        require(c.netlist.length > 0, "no circuit");
        return (c.nIn, c.nOut, 0, c.gateCount);
    }

    function netlist(uint256 id) external view returns (bytes memory) {
        return _circuits[id].netlist;
    }

    function ownerOf(uint256 id) external view returns (address) {
        return _circuits[id].owner;
    }

    function eval(uint256 id, bytes calldata inputs) external view returns (bytes memory outputs) {
        Circuit storage c = _circuits[id];
        require(c.netlist.length > 0, "no circuit");
        uint256 nIn = c.nIn;
        uint256 nGates = c.gateCount;
        // Signal tape: 0, 1, inputs..., then one entry per gate.
        uint256[] memory sig = new uint256[](2 + nIn + nGates);
        sig[1] = 1;
        for (uint256 i = 0; i < nIn; ++i) {
            uint256 byteIdx = i >> 3;
            sig[2 + i] = byteIdx < inputs.length ? (uint8(inputs[byteIdx]) >> (i & 7)) & 1 : 0;
        }
        bytes storage nl = c.netlist;
        for (uint256 g = 0; g < nGates; ++g) {
            uint256 p = g * 7;
            require(uint8(nl[p]) == 0x00, "NAND only");
            uint256 a = _u24(nl, p + 1);
            uint256 b = _u24(nl, p + 4);
            sig[2 + nIn + g] = 1 - (sig[a] & sig[b]);
        }
        outputs = new bytes((c.nOut + 7) / 8);
        for (uint256 i = 0; i < c.nOut; ++i) {
            if (sig[2 + nIn + nGates - c.nOut + i] == 1) {
                outputs[i >> 3] = bytes1(uint8(outputs[i >> 3]) | uint8(1 << (i & 7)));
            }
        }
    }

    function _u24(bytes storage nl, uint256 p) internal view returns (uint256) {
        return (uint256(uint8(nl[p])) << 16) | (uint256(uint8(nl[p + 1])) << 8) | uint256(uint8(nl[p + 2]));
    }
}

/// @notice Minimal factory stand-in: an isCPU registry.
contract MockTapeOutFactory {
    mapping(address => bool) internal _cpus;

    function addCPU(address cpu) external {
        _cpus[cpu] = true;
    }

    function isCPU(address cpu) external view returns (bool) {
        return _cpus[cpu];
    }
}
