// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title TapeOutSignal
 * @notice Encoders for TapeOut circuit inputs (TAP-02 §5): bit i of the
 *         input word is circuit input i, packed least-significant-bit
 *         first — byte i/8, bit i%8.
 *
 * @dev Values are SATURATED to the circuit width, never truncated:
 *      truncation would let 65537 reach a 16-bit circuit as 1 and pass a
 *      check it should fail. Saturation keeps a ceiling comparison exact
 *      as long as the cap itself is below the all-ones value (the Guardian
 *      enforces caps <= 65534 for exactly this reason).
 */
library TapeOutSignal {
    error WidthOutOfRange(uint256 nIn);

    /// @notice min(value, 2^nIn - 1).
    function saturate(uint256 value, uint256 nIn) internal pure returns (uint256) {
        if (nIn == 0 || nIn > 256) revert WidthOutOfRange(nIn);
        uint256 top = nIn == 256 ? type(uint256).max : (uint256(1) << nIn) - 1;
        return value > top ? top : value;
    }

    /// @notice Input bytes for a circuit whose inputs are one value of
    ///         width nIn (e.g. ViperX-style constant comparators, nIn = 16).
    function encode(uint256 value, uint256 nIn) internal pure returns (bytes memory out) {
        uint256 v = saturate(value, nIn);
        out = new bytes((nIn + 7) / 8);
        for (uint256 i = 0; i < out.length; ++i) {
            out[i] = bytes1(uint8(v >> (8 * i)));
        }
    }

    /**
     * @notice Input bytes for a TapeGate two-input comparator: the value
     *         occupies inputs 0..bits-1, the cap inputs bits..2*bits-1.
     *         Both operands are saturated to `bits` width.
     */
    function encodePair(uint256 value, uint256 cap, uint256 bits) internal pure returns (bytes memory) {
        uint256 v = saturate(value, bits);
        uint256 c = saturate(cap, bits);
        return encode(v | (c << bits), 2 * bits);
    }

    /// @notice Input byte for the 3-signal consensus circuit.
    function encodeSignals(bool a, bool b, bool c) internal pure returns (bytes memory out) {
        out = new bytes(1);
        uint8 v = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0);
        out[0] = bytes1(v);
    }
}
