// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { Test } from "forge-std/Test.sol";
import { ITapeOutFactory, ITapeOutProcessor } from "../../src/interfaces/ITapeOut.sol";
import { TapeOutSignal } from "../../src/TapeOutSignal.sol";
import { TapeGateGuardian } from "../../src/TapeGateGuardian.sol";

/**
 * @notice Fork tests against X Layer mainnet (chain 196). These pin the
 *         TapeOut `eval` calling convention against the LIVE protocol —
 *         the same reads anyone can reproduce with eth_call:
 *
 *           forge test --match-path "test/fork/*" \
 *             --fork-url https://xlayerrpc.okx.com
 *
 *         The reference circuits are ViperX's published risk circuits
 *         (processor 0xb57b...e1Fb): #1 leverage_le (x <= 2000),
 *         #2 slippage_le (x <= 200), #3 drawdown_le (x <= 2500),
 *         #4 cooldown_ge (x >= 10). All are 16-bit single-input constant
 *         comparators, verified exhaustively off-chain by their authors.
 */
contract XLayerForkTest is Test {
    address constant FACTORY = 0x1f09DAeFA827f02CBb40967cc91b259763760761;
    address constant VIPERX_PROCESSOR = 0xb57b56034e2dc25161e2512CfC40b24EA3bee1Fb;
    address constant SWAP_ROUTER_02 = 0x4f0C28f5926AFDA16bf2506D5D9e57Ea190f9bcA;

    ITapeOutFactory factory = ITapeOutFactory(FACTORY);
    ITapeOutProcessor processor = ITapeOutProcessor(VIPERX_PROCESSOR);

    function testFactoryState() public view {
        assertGe(factory.cpuCount(), 470);
        assertTrue(factory.isCPU(VIPERX_PROCESSOR));
        assertEq(factory.bem(), 0x60e62Efa9405d6873C5deaBD4E6CC91c25363952);
        assertEq(factory.deployFee(), 10_000_000); // 0.1 BEM (8 decimals)
    }

    function testCircuitShapes() public view {
        (uint32 nIn, uint32 nOut, uint32 nState, uint32 gates) = processor.circuitInfo(1);
        assertEq(nIn, 16);
        assertEq(nOut, 1);
        assertEq(nState, 0);
        assertEq(gates, 38);
        (,,, uint32 gates4) = processor.circuitInfo(4);
        assertEq(gates4, 42);
        assertEq(processor.TAPEOUT_FEE(), 0.0013 ether);
        assertEq(processor.nextId(), 4); // ids start at 1; nextId() returns the latest assigned id
    }

    function _evalBit(uint256 id, uint256 value) internal view returns (uint8) {
        bytes memory out = processor.eval(id, TapeOutSignal.encode(value, 16));
        return uint8(out[0]) & 1;
    }

    function testEvalLeverageBoundaries() public view {
        assertEq(_evalBit(1, 500), 1);
        assertEq(_evalBit(1, 2000), 1); // exactly at the cap passes
        assertEq(_evalBit(1, 2001), 0); // one above fails
        assertEq(_evalBit(1, 2500), 0);
        assertEq(_evalBit(1, 0), 1);
        assertEq(_evalBit(1, 65535), 0);
    }

    function testEvalCooldownFloor() public view {
        assertEq(_evalBit(4, 9), 0);
        assertEq(_evalBit(4, 10), 1);
        assertEq(_evalBit(4, 11), 1);
    }

    function testGuardianShapeDisciplineOnLiveChain() public {
        TapeGateGuardian guardian = new TapeGateGuardian(FACTORY, SWAP_ROUTER_02);
        // ViperX circuits are 16-input constant comparators; TapeGate slots
        // require 32-input two-input comparators, so wiring must fail loudly.
        vm.expectRevert(
            abi.encodeWithSelector(TapeGateGuardian.UnsupportedCircuit.selector, uint256(1), uint32(16), uint32(1), uint32(0))
        );
        guardian.setCircuits(VIPERX_PROCESSOR, 1, 2, 3, 4);
    }
}
