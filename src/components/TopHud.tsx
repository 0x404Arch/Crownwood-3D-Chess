import type {
  Difficulty,
  GameStatus,
  MaterialEvaluation,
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
}

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  casual: 'Casual AI',
  club: 'Club AI',
  master: 'Master AI',
};

export function TopHud({
  turn,
  playerColor,
  isComputerThinking,
  status,
  difficulty,
  material,
  scoreboard,
}: TopHudProps) {
  const playerIsWhite = playerColor === 'w';
  const playerMaterialDiff = playerIsWhite ? material.advantage : -material.advantage;
  const materialText =
    playerMaterialDiff > 0
      ? `+${playerMaterialDiff} Mat`
      : playerMaterialDiff < 0
      ? `${playerMaterialDiff} Mat`
      : 'Even';

  let statusText = '';
  let isAlert = false;

  if (status === 'checkmate') {
    const winner = turn === 'w' ? 'Black' : 'White';
    statusText = `Checkmate · ${winner} wins`;
  } else if (status === 'stalemate') {
    statusText = 'Stalemate · Draw';
  } else if (status === 'draw') {
    statusText = 'Draw';
  } else if (status === 'resigned') {
    statusText = 'Match resigned';
  } else if (isComputerThinking) {
    statusText = 'Computer thinking...';
  } else if (status === 'check') {
    isAlert = true;
    statusText = `Check · ${turn === 'w' ? 'White' : 'Black'} to move`;
  } else {
    const sideLabel = turn === playerColor ? 'Your move' : 'Computer';
    statusText = `${turn === 'w' ? 'White' : 'Black'} · ${sideLabel}`;
  }

  return (
    <header className="pointer-events-none fixed top-0 left-0 right-0 z-10 flex justify-center px-3 pt-2.5 sm:px-6 sm:pt-4">
      <div className="pointer-events-auto flex w-full max-w-4xl items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#181614]/92 px-3.5 py-2 sm:px-5 sm:py-2.5 shadow-lg">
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
        <div className="flex items-center gap-2 sm:gap-3 font-mono text-[11px] sm:text-xs tabular-nums text-[#d8d0c5] whitespace-nowrap">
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

        {/* Right: Active Turn / Check Status */}
        <div className="flex items-center justify-end min-w-0">
          <span
            className={`text-xs sm:text-[13px] font-medium whitespace-nowrap truncate max-w-[130px] sm:max-w-none ${
              isAlert ? 'text-[#ea6b5e]' : 'text-[#d4a853]'
            }`}
          >
            {statusText}
          </span>
        </div>
      </div>
    </header>
  );
}
