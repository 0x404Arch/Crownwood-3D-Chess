import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move, type Square } from 'chess.js';
import { soundEngine } from './audio/soundEngine';
import { BottomDock } from './components/BottomDock';
import { ChessViewport } from './components/ChessViewport';
import { EndgameModal, PromotionModal } from './components/Modals';
import { TopHud } from './components/TopHud';
import { computeMaterialEvaluation, selectBestComputerMove } from './engine/chessAI';
import type {
  CameraPreset,
  Difficulty,
  GameResult,
  GameStatus,
  MoveRecord,
  MoveTimerMode,
  PendingPromotion,
  PieceColor,
  PieceType,
  PlayMode,
  ScoreboardData,
} from './types/chess';

const SCOREBOARD_STORAGE_KEY = 'crownwood_chess_scoreboard_v1';

const DEFAULT_SCOREBOARD: ScoreboardData = {
  wins: 0,
  losses: 0,
  draws: 0,
  streak: 0,
};

function loadScoreboard(): ScoreboardData {
  try {
    const raw = localStorage.getItem(SCOREBOARD_STORAGE_KEY);
    if (!raw) return DEFAULT_SCOREBOARD;
    const parsed = JSON.parse(raw) as Partial<ScoreboardData>;
    return {
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      losses: typeof parsed.losses === 'number' ? parsed.losses : 0,
      draws: typeof parsed.draws === 'number' ? parsed.draws : 0,
      streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
    };
  } catch {
    return DEFAULT_SCOREBOARD;
  }
}

function saveScoreboard(data: ScoreboardData) {
  try {
    localStorage.setItem(SCOREBOARD_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function findKingSquare(chess: Chess, color: PieceColor): Square | null {
  const board = chess.board();
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (cell && cell.type === 'k' && cell.color === color) {
        return `${files[c]}${8 - r}` as Square;
      }
    }
  }
  return null;
}

export default function App() {
  const chessRef = useRef<Chess>(new Chess());
  const aiTimerRef = useRef<number | null>(null);
  const matchIdRef = useRef<number>(1);

  const [playMode] = useState<PlayMode>('vs-computer');
  const [difficulty, setDifficulty] = useState<Difficulty>('club');
  const [playerColor, setPlayerColor] = useState<PieceColor>('w');

  const [boardVersion, setBoardVersion] = useState(0);
  const [lastMoveDetail, setLastMoveDetail] = useState<Move | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [redoRounds, setRedoRounds] = useState<MoveRecord[][]>([]);
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [isComputerThinking, setIsComputerThinking] = useState(false);

  const [resigned, setResigned] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [timerMode, setTimerMode] = useState<MoveTimerMode>('stopwatch');
  const [moveSeconds, setMoveSeconds] = useState(0);
  const [gameResult, setGameResult] = useState<GameResult | null>(null);
  const [showEndgameModal, setShowEndgameModal] = useState(false);

  const [scoreboard, setScoreboard] = useState<ScoreboardData>(() => loadScoreboard());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activePreset, setActivePreset] = useState<CameraPreset>('white');
  const [cameraPresetRequest, setCameraPresetRequest] = useState<{
    preset: CameraPreset;
    seq: number;
  }>({ preset: 'white', seq: 0 });

  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const chess = chessRef.current;
  const turn = chess.turn();
  const isReviewing = reviewPly !== null && reviewPly < moves.length;

  const displayChess = useMemo(() => {
    void boardVersion;
    if (!isReviewing || reviewPly === null) return chess;
    if (reviewPly === 0) return new Chess();
    const record = moves[reviewPly - 1];
    return record ? new Chess(record.fen) : chess;
  }, [boardVersion, chess, isReviewing, moves, reviewPly]);

  const viewportSyncVersion = useMemo(
    () => (isReviewing ? boardVersion * 1000 + (reviewPly ?? 0) + 1 : boardVersion),
    [boardVersion, isReviewing, reviewPly]
  );

  const material = useMemo(() => {
    void boardVersion;
    return computeMaterialEvaluation(displayChess);
  }, [displayChess, boardVersion]);

  const status: GameStatus = useMemo(() => {
    void boardVersion;
    if (resigned) return 'resigned';
    if (timedOut) return 'timeout';
    if (chess.isCheckmate()) return 'checkmate';
    if (chess.isStalemate()) return 'stalemate';
    if (chess.isDraw()) return 'draw';
    if (chess.inCheck()) return 'check';
    return 'active';
  }, [chess, boardVersion, resigned, timedOut]);

  const isGameOver =
    status === 'checkmate' ||
    status === 'stalemate' ||
    status === 'draw' ||
    status === 'resigned' ||
    status === 'timeout';

  const legalTargets = useMemo(() => {
    void boardVersion;
    if (!selectedSquare || isGameOver || isReviewing) return [];
    const verboseMoves = chess.moves({ square: selectedSquare, verbose: true });
    // Deduplicate promotion targets by destination square
    const seen = new Set<Square>();
    const list: { to: Square; isCapture: boolean }[] = [];
    for (const m of verboseMoves) {
      if (seen.has(m.to)) continue;
      seen.add(m.to);
      list.push({ to: m.to, isCapture: Boolean(m.captured) });
    }
    return list;
  }, [chess, selectedSquare, boardVersion, isGameOver, isReviewing]);

  const checkSquare = useMemo(() => {
    void boardVersion;
    if (!displayChess.inCheck()) return null;
    return findKingSquare(displayChess, displayChess.turn());
  }, [displayChess, boardVersion]);

  const lastMovePair = useMemo(() => {
    if (isReviewing && reviewPly !== null) {
      if (reviewPly === 0) return null;
      const reviewed = moves[reviewPly - 1];
      return reviewed ? { from: reviewed.from, to: reviewed.to } : null;
    }
    if (moves.length === 0) return null;
    const last = moves[moves.length - 1];
    return { from: last.from, to: last.to };
  }, [isReviewing, moves, reviewPly]);

  const visualState = useMemo(
    () => ({
      selectedSquare: isReviewing ? null : selectedSquare,
      legalTargets,
      lastMove: lastMovePair,
      checkSquare,
      reducedMotion,
    }),
    [isReviewing, selectedSquare, legalTargets, lastMovePair, checkSquare, reducedMotion]
  );

  const finalizeMatchOutcome = useCallback(
    (result: GameResult) => {
      setGameResult(result);
      setShowEndgameModal(true);
      soundEngine.playEndgame(result.outcome === 'win');

      setScoreboard((prev) => {
        const next: ScoreboardData = {
          wins: prev.wins + (result.outcome === 'win' ? 1 : 0),
          losses: prev.losses + (result.outcome === 'loss' ? 1 : 0),
          draws: prev.draws + (result.outcome === 'draw' ? 1 : 0),
          streak:
            result.outcome === 'win'
              ? prev.streak + 1
              : result.outcome === 'loss'
              ? 0
              : prev.streak,
        };
        saveScoreboard(next);
        return next;
      });
    },
    []
  );

  const evaluatePostMove = useCallback(
    (move: Move) => {
      const currentChess = chessRef.current;
      const evalAfter = computeMaterialEvaluation(currentChess);
      const diffForPlayer =
        playerColor === 'w' ? evalAfter.advantage : -evalAfter.advantage;

      if (currentChess.isCheckmate()) {
        // The side whose turn it now is has been checkmated
        const winner: PieceColor = currentChess.turn() === 'w' ? 'b' : 'w';
        finalizeMatchOutcome({
          outcome: winner === playerColor ? 'win' : 'loss',
          reason: 'checkmate',
          winner,
          materialDiff: diffForPlayer,
        });
        return true;
      }

      if (currentChess.isStalemate()) {
        finalizeMatchOutcome({
          outcome: 'draw',
          reason: 'stalemate',
          winner: 'draw',
          materialDiff: diffForPlayer,
        });
        return true;
      }

      if (currentChess.isDraw()) {
        finalizeMatchOutcome({
          outcome: 'draw',
          reason: 'draw',
          winner: 'draw',
          materialDiff: diffForPlayer,
        });
        return true;
      }

      if (currentChess.inCheck()) {
        soundEngine.playCheck();
      } else if (move.captured) {
        soundEngine.playCapture();
      } else {
        soundEngine.playMove();
      }

      return false;
    },
    [finalizeMatchOutcome, playerColor]
  );

  const executeMove = useCallback(
    (from: Square, to: Square, promotion?: Extract<PieceType, 'q' | 'r' | 'b' | 'n'>) => {
      const currentChess = chessRef.current;
      let moveObj: Move | null = null;
      try {
        moveObj = currentChess.move({ from, to, promotion });
      } catch {
        return false;
      }
      if (!moveObj) return false;

      setSelectedSquare(null);
      setPendingPromotion(null);
      setReviewPly(null);
      if (moveObj.color === playerColor) {
        setRedoRounds([]);
      }
      setLastMoveDetail(moveObj);
      setMoves((prev) => [
        ...prev,
        {
          moveNumber: Math.floor(prev.length / 2) + 1,
          color: moveObj!.color,
          san: moveObj!.san,
          from: moveObj!.from,
          to: moveObj!.to,
          captured: moveObj!.captured,
          promotion: moveObj!.promotion as Extract<PieceType, 'q' | 'r' | 'b' | 'n'> | undefined,
          fen: currentChess.fen(),
        },
      ]);
      setBoardVersion((v) => v + 1);
      const ended = evaluatePostMove(moveObj);
      if (!ended) {
        setMoveSeconds(timerMode === '30s' ? 30 : timerMode === '60s' ? 60 : 0);
      }
      return true;
    },
    [evaluatePostMove, playerColor, timerMode]
  );

  // Trigger Computer AI turn whenever it's the AI's turn in an active match
  useEffect(() => {
    if (isGameOver || pendingPromotion) return;
    if (chess.turn() === playerColor) return;

    const currentMatchId = matchIdRef.current;
    setIsComputerThinking(true);

    const delay = reducedMotion ? 140 : 420;
    aiTimerRef.current = window.setTimeout(() => {
      if (matchIdRef.current !== currentMatchId) return;
      const bestMove = selectBestComputerMove(chess.fen(), difficulty);
      setIsComputerThinking(false);
      if (bestMove && matchIdRef.current === currentMatchId) {
        executeMove(
          bestMove.from,
          bestMove.to,
          bestMove.promotion as Extract<PieceType, 'q' | 'r' | 'b' | 'n'> | undefined
        );
      }
    }, delay);

    return () => {
      if (aiTimerRef.current !== null) {
        clearTimeout(aiTimerRef.current);
        aiTimerRef.current = null;
      }
    };
  }, [boardVersion, chess, difficulty, executeMove, isGameOver, pendingPromotion, playerColor, reducedMotion]);

  const handleSquareTap = useCallback(
    (square: Square) => {
      if (isGameOver || isComputerThinking || pendingPromotion || isReviewing) return;
      const currentChess = chessRef.current;
      if (currentChess.turn() !== playerColor) return;

      // 1. If a piece is already selected, see if tapped square is a legal move
      if (selectedSquare) {
        if (selectedSquare === square) {
          setSelectedSquare(null);
          return;
        }

        const candidateMoves = currentChess.moves({
          square: selectedSquare,
          verbose: true,
        });
        const matchingMoves = candidateMoves.filter((m) => m.to === square);

        if (matchingMoves.length > 0) {
          const needsPromotion = matchingMoves.some((m) => Boolean(m.promotion));
          if (needsPromotion) {
            setPendingPromotion({
              from: selectedSquare,
              to: square,
              color: playerColor,
            });
            return;
          }
          executeMove(selectedSquare, square);
          return;
        }
      }

      // 2. Otherwise check if tapped square has one of the player's pieces
      const pieceOnSquare = currentChess.get(square);
      if (pieceOnSquare && pieceOnSquare.color === playerColor) {
        setSelectedSquare(square);
        soundEngine.playSelect();
      } else {
        setSelectedSquare(null);
      }
    },
    [executeMove, isComputerThinking, isGameOver, isReviewing, pendingPromotion, playerColor, selectedSquare]
  );

  const handleSelectPreset = useCallback((preset: CameraPreset) => {
    setActivePreset(preset);
    setCameraPresetRequest((prev) => ({ preset, seq: prev.seq + 1 }));
  }, []);

  // Reset move timer at the start of every turn
  useEffect(() => {
    if (isGameOver) return;
    const initial = timerMode === '30s' ? 30 : timerMode === '60s' ? 60 : 0;
    setMoveSeconds(initial);
  }, [boardVersion, timerMode, isGameOver]);

  // Tick move timer every second while match is active
  useEffect(() => {
    if (isGameOver || pendingPromotion) return;

    const intervalId = window.setInterval(() => {
      setMoveSeconds((prev) => {
        if (timerMode === 'stopwatch') {
          return prev + 1;
        }
        if (prev <= 1) {
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(intervalId);
  }, [isGameOver, pendingPromotion, timerMode, boardVersion]);

  // Handle countdown expiration when in 30s or 60s limit mode
  useEffect(() => {
    if (timerMode === 'stopwatch' || isGameOver || moveSeconds > 0) return;
    const currentTurn = chessRef.current.turn();
    const diffForPlayer =
      playerColor === 'w' ? material.advantage : -material.advantage;

    if (aiTimerRef.current !== null) {
      clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
    setIsComputerThinking(false);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setTimedOut(true);

    const playerLostOnTime = currentTurn === playerColor;
    finalizeMatchOutcome({
      outcome: playerLostOnTime ? 'loss' : 'win',
      reason: 'timeout',
      winner: currentTurn === 'w' ? 'b' : 'w',
      materialDiff: diffForPlayer,
    });
  }, [finalizeMatchOutcome, isGameOver, material.advantage, moveSeconds, playerColor, timerMode]);

  const handleNewGame = useCallback(
    (side: PieceColor, nextDifficulty: Difficulty, nextTimerMode: MoveTimerMode) => {
      if (aiTimerRef.current !== null) {
        clearTimeout(aiTimerRef.current);
        aiTimerRef.current = null;
      }
      matchIdRef.current += 1;
      chessRef.current = new Chess();

      setPlayerColor(side);
      setDifficulty(nextDifficulty);
      setTimerMode(nextTimerMode);
      setMoveSeconds(nextTimerMode === '30s' ? 30 : nextTimerMode === '60s' ? 60 : 0);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setIsComputerThinking(false);
      setResigned(false);
      setTimedOut(false);
      setGameResult(null);
      setShowEndgameModal(false);
      setReviewPly(null);
      setLastMoveDetail(null);
      setMoves([]);
      setRedoRounds([]);
      setBoardVersion((v) => v + 1);

      const camPreset: CameraPreset = side === 'w' ? 'white' : 'black';
      setActivePreset(camPreset);
      setCameraPresetRequest((prev) => ({ preset: camPreset, seq: prev.seq + 1 }));
    },
    []
  );

  const minPliesForUndo = playerColor === 'w' ? 2 : 3;

  const handleUndo = useCallback(() => {
    if (
      difficulty !== 'casual' ||
      isComputerThinking ||
      isGameOver ||
      isReviewing ||
      chessRef.current.turn() !== playerColor ||
      moves.length < minPliesForUndo
    ) {
      return;
    }

    const currentChess = chessRef.current;
    const undoneSlice = moves.slice(moves.length - 2);
    currentChess.undo();
    currentChess.undo();

    setSelectedSquare(null);
    setPendingPromotion(null);
    setReviewPly(null);
    setLastMoveDetail(null);
    setMoves((prev) => prev.slice(0, prev.length - 2));
    setRedoRounds((prev) => [...prev, undoneSlice]);
    setMoveSeconds(timerMode === '30s' ? 30 : timerMode === '60s' ? 60 : 0);
    setBoardVersion((v) => v + 1);
    soundEngine.playSelect();
  }, [difficulty, isComputerThinking, isGameOver, isReviewing, minPliesForUndo, moves, playerColor, timerMode]);

  const handleRedo = useCallback(() => {
    if (
      difficulty !== 'casual' ||
      isComputerThinking ||
      isGameOver ||
      isReviewing ||
      chessRef.current.turn() !== playerColor ||
      redoRounds.length === 0
    ) {
      return;
    }

    const roundToReplay = redoRounds[redoRounds.length - 1];
    const currentChess = chessRef.current;
    const replayed: MoveRecord[] = [];
    let lastReplayedMove: Move | null = null;

    for (const step of roundToReplay) {
      const m = currentChess.move({
        from: step.from,
        to: step.to,
        promotion: step.promotion,
      });
      if (!m) break;
      lastReplayedMove = m;
      replayed.push({
        ...step,
        fen: currentChess.fen(),
      });
    }

    if (replayed.length === 0) return;

    setSelectedSquare(null);
    setPendingPromotion(null);
    setReviewPly(null);
    setLastMoveDetail(null);
    setMoves((prev) => [...prev, ...replayed]);
    setRedoRounds((prev) => prev.slice(0, prev.length - 1));
    setMoveSeconds(timerMode === '30s' ? 30 : timerMode === '60s' ? 60 : 0);
    setBoardVersion((v) => v + 1);

    if (currentChess.inCheck()) {
      soundEngine.playCheck();
    } else if (lastReplayedMove?.captured) {
      soundEngine.playCapture();
    } else {
      soundEngine.playMove();
    }
  }, [difficulty, isComputerThinking, isGameOver, isReviewing, playerColor, redoRounds, timerMode]);

  const handleResign = useCallback(() => {
    if (isGameOver) return;
    if (aiTimerRef.current !== null) {
      clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
    setIsComputerThinking(false);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setResigned(true);

    const diffForPlayer =
      playerColor === 'w' ? material.advantage : -material.advantage;

    finalizeMatchOutcome({
      outcome: 'loss',
      reason: 'resignation',
      winner: playerColor === 'w' ? 'b' : 'w',
      materialDiff: diffForPlayer,
    });
  }, [finalizeMatchOutcome, isGameOver, material.advantage, playerColor]);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundEngine.setEnabled(next);
      return next;
    });
  }, []);

  const handleResetScoreboard = useCallback(() => {
    setScoreboard(DEFAULT_SCOREBOARD);
    saveScoreboard(DEFAULT_SCOREBOARD);
  }, []);

  const handleSelectReviewPly = useCallback((ply: number | null) => {
    setSelectedSquare(null);
    setLastMoveDetail(null);
    setReviewPly(ply);
  }, []);

  const canUndo =
    difficulty === 'casual' &&
    !isComputerThinking &&
    !isGameOver &&
    !isReviewing &&
    turn === playerColor &&
    moves.length >= minPliesForUndo;

  const canRedo =
    difficulty === 'casual' &&
    !isComputerThinking &&
    !isGameOver &&
    !isReviewing &&
    turn === playerColor &&
    redoRounds.length > 0;

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#121110]">
      {/* 100% Full-Viewport 3D Chessboard */}
      <ChessViewport
        chess={displayChess}
        boardVersion={viewportSyncVersion}
        lastMoveDetail={isReviewing ? null : lastMoveDetail}
        visualState={visualState}
        cameraPresetRequest={cameraPresetRequest}
        onSquareTap={handleSquareTap}
      />

      {/* Compact Top Match & Scoreboard Bar */}
      <TopHud
        turn={turn}
        playerColor={playerColor}
        isComputerThinking={isComputerThinking}
        status={status}
        difficulty={difficulty}
        material={material}
        scoreboard={scoreboard}
        moveSeconds={moveSeconds}
        timerMode={timerMode}
        reviewPly={reviewPly}
        totalPlies={moves.length}
      />

      {/* Collapsible Bottom Control Dock */}
      <BottomDock
        activePreset={activePreset}
        onSelectPreset={handleSelectPreset}
        canUndo={canUndo}
        onUndo={handleUndo}
        canRedo={canRedo}
        onRedo={handleRedo}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        playMode={playMode}
        difficulty={difficulty}
        playerColor={playerColor}
        timerMode={timerMode}
        onNewGame={handleNewGame}
        onResign={handleResign}
        onResetScoreboard={handleResetScoreboard}
        isGameOver={isGameOver}
        moves={moves}
        material={material}
        reviewPly={reviewPly}
        onSelectReviewPly={handleSelectReviewPly}
      />

      {/* Pawn Promotion Picker */}
      {pendingPromotion && (
        <PromotionModal
          pending={pendingPromotion}
          onSelect={(pieceType) =>
            executeMove(pendingPromotion.from, pendingPromotion.to, pieceType)
          }
          onCancel={() => setPendingPromotion(null)}
        />
      )}

      {/* Match Completion Summary */}
      {gameResult && showEndgameModal && (
        <EndgameModal
          result={gameResult}
          scoreboard={scoreboard}
          onPlayAgain={() => handleNewGame(playerColor, difficulty, timerMode)}
          onReviewBoard={() => setShowEndgameModal(false)}
        />
      )}
    </main>
  );
}
