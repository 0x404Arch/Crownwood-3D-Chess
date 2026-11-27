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
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [isComputerThinking, setIsComputerThinking] = useState(false);

  const [resigned, setResigned] = useState(false);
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
  const material = useMemo(() => {
    void boardVersion;
    return computeMaterialEvaluation(chess);
  }, [chess, boardVersion]);

  const status: GameStatus = useMemo(() => {
    void boardVersion;
    if (resigned) return 'resigned';
    if (chess.isCheckmate()) return 'checkmate';
    if (chess.isStalemate()) return 'stalemate';
    if (chess.isDraw()) return 'draw';
    if (chess.inCheck()) return 'check';
    return 'active';
  }, [chess, boardVersion, resigned]);

  const isGameOver = status === 'checkmate' || status === 'stalemate' || status === 'draw' || status === 'resigned';

  const legalTargets = useMemo(() => {
    void boardVersion;
    if (!selectedSquare || isGameOver) return [];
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
  }, [chess, selectedSquare, boardVersion, isGameOver]);

  const checkSquare = useMemo(() => {
    void boardVersion;
    if (!chess.inCheck()) return null;
    return findKingSquare(chess, chess.turn());
  }, [chess, boardVersion]);

  const lastMovePair = useMemo(() => {
    if (moves.length === 0) return null;
    const last = moves[moves.length - 1];
    return { from: last.from, to: last.to };
  }, [moves]);

  const visualState = useMemo(
    () => ({
      selectedSquare,
      legalTargets,
      lastMove: lastMovePair,
      checkSquare,
      reducedMotion,
    }),
    [selectedSquare, legalTargets, lastMovePair, checkSquare, reducedMotion]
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
        },
      ]);
      setBoardVersion((v) => v + 1);
      evaluatePostMove(moveObj);
      return true;
    },
    [evaluatePostMove]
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
      if (isGameOver || isComputerThinking || pendingPromotion) return;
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
    [executeMove, isComputerThinking, isGameOver, pendingPromotion, playerColor, selectedSquare]
  );

  const handleSelectPreset = useCallback((preset: CameraPreset) => {
    setActivePreset(preset);
    setCameraPresetRequest((prev) => ({ preset, seq: prev.seq + 1 }));
  }, []);

  const handleNewGame = useCallback(
    (side: PieceColor, nextDifficulty: Difficulty) => {
      if (aiTimerRef.current !== null) {
        clearTimeout(aiTimerRef.current);
        aiTimerRef.current = null;
      }
      matchIdRef.current += 1;
      chessRef.current = new Chess();

      setPlayerColor(side);
      setDifficulty(nextDifficulty);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setIsComputerThinking(false);
      setResigned(false);
      setGameResult(null);
      setShowEndgameModal(false);
      setLastMoveDetail(null);
      setMoves([]);
      setBoardVersion((v) => v + 1);

      const camPreset: CameraPreset = side === 'w' ? 'white' : 'black';
      setActivePreset(camPreset);
      setCameraPresetRequest((prev) => ({ preset: camPreset, seq: prev.seq + 1 }));
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (isComputerThinking || isGameOver || moves.length === 0) return;
    const currentChess = chessRef.current;

    // Undo Computer's reply + Player's last move (or 1 move if player hasn't received reply)
    let undoCount = 0;
    if (currentChess.turn() === playerColor && currentChess.history().length >= 2) {
      currentChess.undo();
      currentChess.undo();
      undoCount = 2;
    } else if (currentChess.history().length >= 1 && playerColor === 'w') {
      currentChess.undo();
      undoCount = 1;
    }

    if (undoCount > 0) {
      setSelectedSquare(null);
      setPendingPromotion(null);
      setLastMoveDetail(null);
      setMoves((prev) => prev.slice(0, Math.max(0, prev.length - undoCount)));
      setBoardVersion((v) => v + 1);
      soundEngine.playSelect();
    }
  }, [isComputerThinking, isGameOver, moves.length, playerColor]);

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

  const canUndo =
    !isComputerThinking &&
    !isGameOver &&
    ((turn === playerColor && moves.length >= 2) ||
      (playerColor === 'w' && moves.length === 1));

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#121110]">
      {/* 100% Full-Viewport 3D Chessboard */}
      <ChessViewport
        chess={chess}
        boardVersion={boardVersion}
        lastMoveDetail={lastMoveDetail}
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
      />

      {/* Collapsible Bottom Control Dock */}
      <BottomDock
        activePreset={activePreset}
        onSelectPreset={handleSelectPreset}
        canUndo={canUndo}
        onUndo={handleUndo}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        playMode={playMode}
        difficulty={difficulty}
        playerColor={playerColor}
        onNewGame={handleNewGame}
        onResign={handleResign}
        onResetScoreboard={handleResetScoreboard}
        isGameOver={isGameOver}
        moves={moves}
        material={material}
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
          onPlayAgain={() => handleNewGame(playerColor, difficulty)}
          onReviewBoard={() => setShowEndgameModal(false)}
        />
      )}
    </main>
  );
}
