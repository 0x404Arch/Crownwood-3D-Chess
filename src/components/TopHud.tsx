import type {
  Difficulty,
  GameStatus,
  MaterialEvaluation,
  MoveTimerMode,
  PieceColor,
  ScoreboardData,
} from '../types/chess';

interface TopHudProps {
  turn: PieceColor;
  playerColor: PieceColor;
  isComputerThinking: boolean;
  status: GameStatus;
  difficulty: Difficulty;
  material: MaterialEvaluation;
  scoreboard: ScoreboardData;
  moveSeconds: number;
  timerMode: MoveTimerMode;
  reviewPly: number | null;
  totalPlies: number;
}

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  casual: 'Casual AI',
  club: 'Club AI',
  master: 'Master AI',
};

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function TopHud({
  turn,
  playerColor,
  isComputerThinking,
  status,
  difficulty,
  material,
  scoreboard,
  moveSeconds,
  timerMode,
  reviewPly,
  totalPlies,
}: TopHudProps) {
  const playerIsWhite = playerColor === 'w';
  const playerMaterialDiff = playerIsWhite ? material.advantage : -material.advantage;
  const materialText =
    playerMaterialDiff > 0
      ? `+${playerMaterialDiff} Mat`
      : playerMaterialDiff < 0
      ? `${playerMaterialDiff} Mat`
      : 'Even';

  const isReviewing = reviewPly !== null && reviewPly < totalPlies;
  let statusText = '';
  let isAlert = false;

  if (isReviewing) {
    statusText = `Review · Move ${Math.ceil(reviewPly / 2)}`;
  } else if (status === 'checkmate') {
    const winner = turn === 'w' ? 'Black' : 'White';
    statusText = `Checkmate · ${winner} wins`;
  } else if (status === 'stalemate') {
    statusText = 'Stalemate · Draw';
  } else if (status === 'draw') {
    statusText = 'Draw';
  } else if (status === 'resigned') {
    statusText = 'Match resigned';
  } else if (status === 'timeout') {
    statusText = 'Time expired';
  } else if (isComputerThinking) {
    statusText = 'Computer thinking...';
  } else if (status === 'check') {
    isAlert = true;
    statusText = `Check · ${turn === 'w' ? 'White' : 'Black'}`;
  } else {
    const sideLabel = turn === playerColor ? 'Your move' : 'Computer';
    statusText = `${turn === 'w' ? 'White' : 'Black'} · ${sideLabel}`;
  }

  const isLowTime = timerMode !== 'stopwatch' && moveSeconds <= 10 && status !== 'timeout';

  return (
    <header className="pointer-events-none fixed top-0 left-0 right-0 z-10 flex justify-center px-3 pt-2.5 sm:px-6 sm:pt-4">
      <div className="pointer-events-auto flex w-full max-w-4xl items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-[#181614]/92 px-3.5 py-2 sm:px-5 sm:py-2.5 shadow-lg">
        {/* Left: Wordmark */}
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#f3efe8] whitespace-nowrap shrink-0">
            Crownwood
          </h1>
          <span className="hidden md:inline text-xs text-[#9c9489] whitespace-nowrap">
            {DIFFICULTY_LABEL[difficulty]}
          </span>
        </div>

        {/* Center: Clean unboxed Scoreboard & Material Advantage */}
        <div className="flex items-center gap-1.5 sm:gap-3 font-mono text-[11px] sm:text-xs tabular-nums text-[#d8d0c5] whitespace-nowrap">
          <span
            className={
              playerMaterialDiff > 0
                ? 'text-[#d4a853] font-medium'
                : playerMaterialDiff < 0
                ? 'text-[#b7897e]'
                : 'text-[#9c9489]'
            }
            title="Live material differential relative to your pieces"
          >
            {materialText}
          </span>
          <span aria-hidden="true" className="text-white/20">
            ·
          </span>
          <span title="Session Match Score: Wins - Losses - Draws">
            <span className="text-[#f3efe8] font-medium">{scoreboard.wins}W</span>
            <span className="text-[#8e867c]"> / </span>
            <span className="text-[#d8d0c5]">{scoreboard.losses}L</span>
            <span className="text-[#8e867c]"> / </span>
            <span className="text-[#9c9489]">{scoreboard.draws}D</span>
          </span>
        </div>

        {/* Right: Active Turn & Move Timer */}
        <div className="flex items-center justify-end gap-1.5 sm:gap-2 min-w-0">
          <span
            className={`hidden sm:inline text-xs sm:text-[13px] font-medium whitespace-nowrap truncate max-w-[140px] sm:max-w-none ${
              isAlert ? 'text-[#ea6b5e]' : 'text-[#d4a853]'
            }`}
          >
            {statusText}
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-white/20 text-xs">
            ·
          </span>
          <span
            title={timerMode === 'stopwatch' ? 'Current move elapsed time' : 'Time remaining for this move'}
            className={`font-mono text-xs sm:text-[13px] font-medium tabular-nums whitespace-nowrap ${
              isLowTime ? 'text-[#ea6b5e]' : 'text-[#f3efe8]'
            }`}
          >
            {formatClock(moveSeconds)}
          </span>
        </div>
      </div>
    </header>
  );
}
