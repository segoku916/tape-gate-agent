// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { Test } from "forge-std/Test.sol";
import { TapeGateGuardian } from "../src/TapeGateGuardian.sol";
import { MockTapeOutProcessor, MockTapeOutFactory } from "../src/mocks/MockTapeOut.sol";
import { MockERC20, MockSwapRouter } from "../src/mocks/MockTokens.sol";
import { NetlistData } from "../src/netlists/NetlistData.sol";

/**
 * @notice Guardian tests run the REAL generated TAP-02 netlists: the mock
 *         processor evaluates the exact bytes that will be taped out on
 *         X Layer mainnet (see circuits/ and NetlistData.sol).
 */
contract TapeGateGuardianTest is Test {
    MockTapeOutFactory factory;
    MockTapeOutProcessor processor;
    MockSwapRouter router;
    TapeGateGuardian guardian;
    MockERC20 tokenIn; // 6 decimals, USDT0-like
    MockERC20 tokenOut; // 18 decimals, WOKB-like

    address user = makeAddr("user");
    address agent = makeAddr("agent");

    uint256 sizeId;
    uint256 slippageId;
    uint256 dailyId;
    uint256 signalId;

    function setUp() public {
        factory = new MockTapeOutFactory();
        processor = new MockTapeOutProcessor();
        router = new MockSwapRouter();
        factory.addCPU(address(processor));

        vm.deal(address(this), 100 ether);
        sizeId = processor.tapeout{ value: 0.0013 ether }(NetlistData.SIZE_LE, 32, 1);
        slippageId = processor.tapeout{ value: 0.0013 ether }(NetlistData.SLIPPAGE_LE, 32, 1);
        dailyId = processor.tapeout{ value: 0.0013 ether }(NetlistData.DAILY_LE, 32, 1);
        signalId = processor.tapeout{ value: 0.0013 ether }(NetlistData.SIGNAL_AND, 3, 1);

        guardian = new TapeGateGuardian(address(factory), address(router));
        guardian.setCircuits(address(processor), sizeId, slippageId, dailyId, signalId);

        tokenIn = new MockERC20("Tether USD0", "USDT0", 6);
        tokenOut = new MockERC20("Wrapped OKB", "WOKB", 18);
        tokenIn.mint(user, 1_000_000e6);
        tokenOut.mint(address(router), 1_000_000e18);

        vm.startPrank(user);
        tokenIn.approve(address(guardian), type(uint256).max);
        guardian.setCaps(100, 200, 250); // size <= 100, slippage <= 200 bps, daily <= 250
        guardian.setExecutor(agent, true);
        vm.stopPrank();
    }

    // ---- circuit wiring -------------------------------------------------

    function testCircuitShapesRecorded() public view {
        (uint32 nIn, uint32 nOut, uint32 nState, uint32 gates) = processor.circuitInfo(sizeId);
        assertEq(nIn, 32);
        assertEq(nOut, 1);
        assertEq(nState, 0);
        assertEq(gates, 208);
        (uint32 sIn,,,) = processor.circuitInfo(signalId);
        assertEq(sIn, 3);
    }

    function testSetCircuitsRejectsNonFactoryProcessor() public {
        MockTapeOutProcessor stranger = new MockTapeOutProcessor();
        vm.expectRevert(abi.encodeWithSelector(TapeGateGuardian.NotTapeOutProcessor.selector, address(stranger)));
        guardian.setCircuits(address(stranger), sizeId, slippageId, dailyId, signalId);
    }

    function testSetCircuitsRejectsWrongShape() public {
        // signal_and (3 inputs) in a comparator slot (needs 32) must fail loudly.
        vm.expectRevert(
            abi.encodeWithSelector(TapeGateGuardian.UnsupportedCircuit.selector, signalId, uint32(3), uint32(1), uint32(0))
        );
        guardian.setCircuits(address(processor), signalId, slippageId, dailyId, signalId);
    }

    // ---- checkTrade -----------------------------------------------------

    function testCheckPassAll() public view {
        uint32 bits = guardian.checkTrade(user, 50, 100, true, true, true);
        assertEq(bits, 0);
    }

    function testCheckBoundariesPass() public view {
        // Exactly at every cap passes (comparators are <=).
        assertEq(guardian.checkTrade(user, 100, 200, true, true, true), 0);
    }

    function testSizeReject() public view {
        uint32 bits = guardian.checkTrade(user, 101, 100, true, true, true);
        assertEq(bits & guardian.BIT_SIZE(), guardian.BIT_SIZE());
    }

    function testSlippageReject() public view {
        uint32 bits = guardian.checkTrade(user, 50, 201, true, true, true);
        assertEq(bits, guardian.BIT_SLIPPAGE());
    }

    function testSignalReject() public view {
        assertEq(guardian.checkTrade(user, 50, 100, true, false, true), guardian.BIT_SIGNAL());
        assertEq(guardian.checkTrade(user, 50, 100, false, false, false), guardian.BIT_SIGNAL());
    }

    function testMultipleFailuresCombineBits() public view {
        uint32 bits = guardian.checkTrade(user, 101, 100, false, true, true);
        assertEq(bits, guardian.BIT_SIZE() | guardian.BIT_SIGNAL());
    }

    function testSaturationFailsWideValues() public view {
        // 70000 saturates to 65535, which fails the max legal cap (65534) —
        // and the user's 100 cap here. A truncating encoder would pass it as 4464.
        uint32 bits = guardian.checkTrade(user, 70000, 100, true, true, true);
        assertEq(bits & guardian.BIT_SIZE(), guardian.BIT_SIZE());
    }

    function testCapAboveMaxReverts() public {
        vm.prank(user);
        vm.expectRevert(abi.encodeWithSelector(TapeGateGuardian.CapTooLarge.selector, 65534));
        guardian.setCaps(65535, 200, 250);
    }

    // ---- executeSwap ----------------------------------------------------

    function _swap(uint256 amountIn, uint256 minOut, uint256 quote) internal returns (uint256) {
        vm.prank(agent);
        return guardian.executeSwap(user, address(tokenIn), address(tokenOut), 3000, amountIn, minOut, quote, true, true, true);
    }

    function testExecuteSwapHappyPath() public {
        uint256 out = _swap(60e6, 59.4e6, 60e6); // 60 units, 1% min-out slippage = 100 bps
        assertEq(out, 60e6); // mock router is 1:1 in raw units
        assertEq(tokenOut.balanceOf(user), 60e6);
        assertEq(guardian.spentToday(user), 60);
    }

    function testDailyCapAccumulatesAndRejects() public {
        _swap(100e6, 99e6, 100e6);
        _swap(100e6, 99e6, 100e6);
        assertEq(guardian.spentToday(user), 200);
        // 200 + 51 = 251 > 250 daily cap -> bit 4 only (size 51 <= 100 passes).
        uint32 bits = guardian.checkTrade(user, 51, 100, true, true, true);
        assertEq(bits, guardian.BIT_DAILY());
        // And the swap itself reverts with the same diagnostic.
        vm.expectRevert(abi.encodeWithSelector(TapeGateGuardian.TapeGateRejected.selector, guardian.BIT_DAILY()));
        vm.prank(agent);
        guardian.executeSwap(user, address(tokenIn), address(tokenOut), 3000, 51e6, 50.49e6, 51e6, true, true, true);
    }

    function testDayRolloverResetsDailySpend() public {
        _swap(100e6, 99e6, 100e6);
        assertEq(guardian.spentToday(user), 100);
        vm.warp(block.timestamp + 1 days);
        assertEq(guardian.spentToday(user), 0);
        assertEq(guardian.checkTrade(user, 100, 100, true, true, true), 0);
    }

    function testExecuteSwapRejectedBySize() public {
        vm.expectRevert(abi.encodeWithSelector(TapeGateGuardian.TapeGateRejected.selector, guardian.BIT_SIZE()));
        vm.prank(agent);
        guardian.executeSwap(user, address(tokenIn), address(tokenOut), 3000, 101e6, 99.99e6, 101e6, true, true, true);
        // No funds moved.
        assertEq(tokenIn.balanceOf(address(guardian)), 0);
        assertEq(guardian.spentToday(user), 0);
    }

    function testUnauthorizedExecutorCannotTrade() public {
        vm.prank(address(0xBAD));
        vm.expectRevert(TapeGateGuardian.NotExecutor.selector);
        guardian.executeSwap(user, address(tokenIn), address(tokenOut), 3000, 10e6, 9.9e6, 10e6, true, true, true);
    }

    function testUserPauseByRevokingExecutor() public {
        vm.prank(user);
        guardian.setExecutor(agent, false);
        vm.prank(agent);
        vm.expectRevert(TapeGateGuardian.NotExecutor.selector);
        guardian.executeSwap(user, address(tokenIn), address(tokenOut), 3000, 10e6, 9.9e6, 10e6, true, true, true);
    }

    function testUserCanTradeWithoutExecutor() public {
        vm.prank(user);
        uint256 out =
            guardian.executeSwap(user, address(tokenIn), address(tokenOut), 3000, 10e6, 9.9e6, 10e6, true, true, true);
        assertEq(out, 10e6);
    }
}
