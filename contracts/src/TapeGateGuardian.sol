// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { ITapeOutFactory, ITapeOutProcessor } from "./interfaces/ITapeOut.sol";
import { TapeOutSignal } from "./TapeOutSignal.sol";

interface IERC20Minimal {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
    function decimals() external view returns (uint8);
}

interface ISwapRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
}

/**
 * @title TapeGateGuardian
 * @notice Non-custodial swap gate for TapeGate Agent on X Layer (chain 196).
 *
 *         Before any swap, this contract evaluates four TapeOut circuits on
 *         the project's processor:
 *           bit 1  size_le      trade size (whole-token units) <= user's per-trade cap
 *           bit 2  slippage_le  quoted slippage (bps) <= user's slippage cap
 *           bit 4  daily_le     spent today + trade size <= user's daily cap
 *           bit 8  signal_and   trend OK AND volatility OK AND liquidity OK
 *         The caps are the user's own, passed to the circuits as INPUTS —
 *         the netlists are generic comparators, so changing a cap never
 *         needs a re-tape-out. If any circuit outputs 0 the swap reverts
 *         with TapeGateRejected(bits) and no funds move.
 *
 *         Funds stay in the user's wallet: the user approves this contract
 *         for tokenIn, authorizes an executor (the agent), and the swap
 *         output goes straight back to the user. The user can revoke the
 *         executor or the approval at any time — that is the pause button.
 *
 *         Caps are capped at 65534 so TapeOutSignal saturation stays exact:
 *         a wider value saturates to 65535, which fails every legal cap.
 */
contract TapeGateGuardian {
    // Diagnostic bits (also the revert payload of TapeGateRejected).
    uint32 public constant BIT_SIZE = 1;
    uint32 public constant BIT_SLIPPAGE = 2;
    uint32 public constant BIT_DAILY = 4;
    uint32 public constant BIT_SIGNAL = 8;

    uint256 public constant MAX_CAP = 65534;
    uint256 internal constant SECONDS_PER_DAY = 86400;

    struct Caps {
        uint256 sizeCap; // whole-token units of tokenIn
        uint256 slippageCapBps; // basis points
        uint256 dailyCap; // whole-token units of tokenIn per day
        bool set;
    }

    struct CircuitSet {
        address processor;
        uint256 sizeId;
        uint256 slippageId;
        uint256 dailyId;
        uint256 signalId;
        bool set;
    }

    address public owner;
    ITapeOutFactory public immutable tapeoutFactory;
    ISwapRouter02 public immutable swapRouter;
    CircuitSet public circuits;

    mapping(address => Caps) public capsOf;
    mapping(address => mapping(address => bool)) public isExecutor;
    /// @notice Whole-token units spent by a user on a given day index.
    mapping(address => mapping(uint256 => uint256)) public spentOnDay;

    event CircuitsSet(address processor, uint256 sizeId, uint256 slippageId, uint256 dailyId, uint256 signalId);
    event CapsSet(address indexed user, uint256 sizeCap, uint256 slippageCapBps, uint256 dailyCap);
    event ExecutorSet(address indexed user, address indexed executor, bool allowed);
    event TradeExecuted(
        address indexed user, address tokenIn, address tokenOut, uint256 amountIn, uint256 amountOut, uint256 sizeUnits
    );
    event TradeChecked(address indexed user, uint32 diagnosticBits, uint256 sizeUnits, uint256 slippageBps);

    error NotOwner();
    error NotExecutor();
    error CapsNotSet();
    error CapTooLarge(uint256 cap);
    error ZeroAmount();
    error NotTapeOutProcessor(address processor);
    error UnsupportedCircuit(uint256 circuitId, uint32 nIn, uint32 nOut, uint32 nState);
    error CircuitsNotSet();
    error TapeGateRejected(uint32 diagnosticBits);
    error TransferFailed();
    error QuoteTooLow();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(address _tapeoutFactory, address _swapRouter) {
        owner = msg.sender;
        tapeoutFactory = ITapeOutFactory(_tapeoutFactory);
        swapRouter = ISwapRouter02(_swapRouter);
    }

    // =========================================================================
    // CONFIGURATION
    // =========================================================================

    /**
     * @notice Points the four checks at taped-out circuits on one processor.
     *         The processor must belong to the TapeOut factory; comparators
     *         must be 32-in/1-out combinational, the consensus circuit 3-in.
     */
    function setCircuits(address processor, uint256 sizeId, uint256 slippageId, uint256 dailyId, uint256 signalId)
        external
        onlyOwner
    {
        if (!tapeoutFactory.isCPU(processor)) revert NotTapeOutProcessor(processor);
        _requireShape(processor, sizeId, 32);
        _requireShape(processor, slippageId, 32);
        _requireShape(processor, dailyId, 32);
        _requireShape(processor, signalId, 3);
        circuits = CircuitSet(processor, sizeId, slippageId, dailyId, signalId, true);
        emit CircuitsSet(processor, sizeId, slippageId, dailyId, signalId);
    }

    function _requireShape(address processor, uint256 circuitId, uint32 wantNIn) internal view {
        (uint32 nIn, uint32 nOut, uint32 nState,) = ITapeOutProcessor(processor).circuitInfo(circuitId);
        if (nIn != wantNIn || nOut != 1 || nState != 0) {
            revert UnsupportedCircuit(circuitId, nIn, nOut, nState);
        }
    }

    /// @notice A user sets their own caps. All caps must be <= 65534.
    function setCaps(uint256 sizeCap, uint256 slippageCapBps, uint256 dailyCap) external {
        if (sizeCap > MAX_CAP || slippageCapBps > MAX_CAP || dailyCap > MAX_CAP) {
            revert CapTooLarge(MAX_CAP);
        }
        capsOf[msg.sender] = Caps(sizeCap, slippageCapBps, dailyCap, true);
        emit CapsSet(msg.sender, sizeCap, slippageCapBps, dailyCap);
    }

    /// @notice A user authorizes (or revokes) an agent executor. Revoking is
    ///         the pause button; the agent can never move funds on its own.
    function setExecutor(address executor, bool allowed) external {
        isExecutor[msg.sender][executor] = allowed;
        emit ExecutorSet(msg.sender, executor, allowed);
    }

    // =========================================================================
    // EVALUATION
    // =========================================================================

    function dayIndex() public view returns (uint256) {
        return block.timestamp / SECONDS_PER_DAY;
    }

    function spentToday(address user) public view returns (uint256) {
        return spentOnDay[user][dayIndex()];
    }

    /**
     * @notice Evaluates the four circuits for a proposed trade.
     * @return diagnosticBits 0 = pass; otherwise one bit per failed check.
     */
    function checkTrade(
        address user,
        uint256 sizeUnits,
        uint256 slippageBps,
        bool trendOk,
        bool volatilityOk,
        bool liquidityOk
    ) public view returns (uint32 diagnosticBits) {
        if (!circuits.set) revert CircuitsNotSet();
        Caps storage caps = capsOf[user];
        if (!caps.set) revert CapsNotSet();
        ITapeOutProcessor processor = ITapeOutProcessor(circuits.processor);

        if (!_eval(processor, circuits.sizeId, TapeOutSignal.encodePair(sizeUnits, caps.sizeCap, 16))) {
            diagnosticBits |= BIT_SIZE;
        }
        if (!_eval(processor, circuits.slippageId, TapeOutSignal.encodePair(slippageBps, caps.slippageCapBps, 16))) {
            diagnosticBits |= BIT_SLIPPAGE;
        }
        uint256 projected = spentToday(user) + sizeUnits;
        if (!_eval(processor, circuits.dailyId, TapeOutSignal.encodePair(projected, caps.dailyCap, 16))) {
            diagnosticBits |= BIT_DAILY;
        }
        if (!_eval(processor, circuits.signalId, TapeOutSignal.encodeSignals(trendOk, volatilityOk, liquidityOk))) {
            diagnosticBits |= BIT_SIGNAL;
        }
    }

    function _eval(ITapeOutProcessor processor, uint256 circuitId, bytes memory inputs) internal view returns (bool) {
        bytes memory out = processor.eval(circuitId, inputs);
        // Output bit 0 is the circuit's single output (TAP-02 §5).
        return out.length > 0 && (uint8(out[0]) & 1) == 1;
    }

    // =========================================================================
    // EXECUTION
    // =========================================================================

    /**
     * @notice Executes a gated swap for `user`. Caller must be the user or
     *         an executor the user authorized. The trade size fed to the
     *         circuits is derived on-chain from amountIn and the token's
     *         decimals (whole-token units), so the size check is bound to
     *         the real amount. Slippage is derived from the agent's quote
     *         and amountOutMinimum.
     */
    function executeSwap(
        address user,
        address tokenIn,
        address tokenOut,
        uint24 fee,
        uint256 amountIn,
        uint256 amountOutMinimum,
        uint256 quotedAmountOut,
        bool trendOk,
        bool volatilityOk,
        bool liquidityOk
    ) external returns (uint256 amountOut) {
        if (msg.sender != user && !isExecutor[user][msg.sender]) revert NotExecutor();
        if (amountIn == 0) revert ZeroAmount();
        if (quotedAmountOut == 0 || amountOutMinimum > quotedAmountOut) revert QuoteTooLow();

        (uint256 sizeUnits, uint256 slippageBps) =
            _deriveSignals(tokenIn, amountIn, amountOutMinimum, quotedAmountOut);

        uint32 bits = checkTrade(user, sizeUnits, slippageBps, trendOk, volatilityOk, liquidityOk);
        emit TradeChecked(user, bits, sizeUnits, slippageBps);
        if (bits != 0) revert TapeGateRejected(bits);

        spentOnDay[user][dayIndex()] += sizeUnits;

        if (!IERC20Minimal(tokenIn).transferFrom(user, address(this), amountIn)) revert TransferFailed();
        if (!IERC20Minimal(tokenIn).approve(address(swapRouter), amountIn)) revert TransferFailed();
        amountOut = swapRouter.exactInputSingle(
            ISwapRouter02.ExactInputSingleParams({
                tokenIn: tokenIn,
                tokenOut: tokenOut,
                fee: fee,
                recipient: user,
                amountIn: amountIn,
                amountOutMinimum: amountOutMinimum,
                sqrtPriceLimitX96: 0
            })
        );
        emit TradeExecuted(user, tokenIn, tokenOut, amountIn, amountOut, sizeUnits);
    }

    /// @dev Trade size in whole-token units of tokenIn (bound to amountIn via
    ///      the token's own decimals) and slippage in bps implied by the
    ///      agent's quote versus the enforced minimum-out.
    function _deriveSignals(address tokenIn, uint256 amountIn, uint256 amountOutMinimum, uint256 quotedAmountOut)
        internal
        view
        returns (uint256 sizeUnits, uint256 slippageBps)
    {
        uint256 unit = 10 ** uint256(IERC20Minimal(tokenIn).decimals());
        sizeUnits = amountIn / unit;
        slippageBps = ((quotedAmountOut - amountOutMinimum) * 10000) / quotedAmountOut;
    }
}
