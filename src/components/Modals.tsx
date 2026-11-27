import type { GameResult, PendingPromotion, PieceType, ScoreboardData } from '../types/chess';

interface PromotionModalProps {
  pending: PendingPromotion;
  onSelect: (piece: Extract<PieceType, 'q' | 'r' | 'b' | 'n'>) => void;
  onCancel: () => void;
}

const PROMOTION_OPTIONS: {
  type: Extract<PieceType, 'q' | 'r' | 'b' | 'n'>;
  label: string;
  glyphWhite: string;
  glyphBlack: string;
}[] = [
  { type: 'q', label: 'Queen', glyphWhite: '♕', glyphBlack: '♛' },
  { type: 'r', label: 'Rook', glyphWhite: '♖', glyphBlack: '♜' },
  { type: 'b', label: 'Bishop', glyphWhite: '♗', glyphBlack: '♝' },
  { type: 'n', label: 'Knight', glyphWhite: '♘', glyphBlack: '♞' },
];

export function PromotionModal({ pending, onSelect, onCancel }: PromotionModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Choose pawn promotion piece"
    >
      <div className="w-full max-w-xs rounded-xl border border-white/12 bg-[#1a1815] p-5 shadow-2xl space-y-4">
        <div className="text-center space-y-1">
          <h2 className="font-display text-2xl font-semibold text-[#f3efe8]">
            Promote Pawn
          </h2>
          <p className="text-xs text-[#a8a095]">
            Select the piece to place on {pending.to.toUpperCase()}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {PROMOTION_OPTIONS.map((opt) => (
            <button
              key={opt.type}
              type="button"
              onClick={() => onSelect(opt.type)}
              className="min-h-[64px] flex flex-col items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#121110] hover:border-[#d4a853] hover:bg-[#24201b] transition-colors cursor-pointer"
            >
              <span className="text-2xl leading-none text-[#f3efe8]">
                {pending.color === 'w' ? opt.glyphWhite : opt.glyphBlack}
              </span>
              <span className="text-xs font-medium text-[#d8d0c5]">{opt.label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="w-full min-h-[44px] rounded-lg border border-white/10 text-xs font-medium text-[#9c9489] hover:text-[#f3efe8] transition-colors cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

interface EndgameModalProps {
  result: GameResult;
  scoreboard: ScoreboardData;
  onPlayAgain: () => void;
  onReviewBoard: () => void;
}

export function EndgameModal({
  result,
  scoreboard,
  onPlayAgain,
  onReviewBoard,
}: EndgameModalProps) {
  const headline =
    result.outcome === 'win'
      ? 'Victory'
      : result.outcome === 'loss'
      ? 'Defeat'
      : 'Draw';

  const reasonLabel =
    result.reason === 'checkmate'
      ? 'By Checkmate'
      : result.reason === 'stalemate'
      ? 'By Stalemate'
      : result.reason === 'resignation'
      ? 'By Resignation'
      : result.reason === 'timeout'
      ? 'By Move Timeout'
      : 'Draw Agreement / Repetition';

  const materialSummary =
    result.materialDiff > 0
      ? `+${result.materialDiff} material advantage`
      : result.materialDiff < 0
      ? `${result.materialDiff} material balance`
      : 'Even material';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Match result"
    >
      <div className="w-full max-w-sm rounded-xl border border-white/12 bg-[#1a1815] p-6 shadow-2xl space-y-5 text-center">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#d4a853]">{reasonLabel}</p>
          <h2 className="font-display text-3xl font-semibold text-[#f3efe8]">
            {headline}
          </h2>
          <p className="text-xs text-[#a8a095]">{materialSummary}</p>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-lg border border-white/10 bg-[#121110] p-3 font-mono tabular-nums">
          <div>
            <div className="text-lg font-semibold text-[#f3efe8]">{scoreboard.wins}</div>
            <div className="text-[11px] text-[#9c9489]">Wins</div>
          </div>
          <div>
            <div className="text-lg font-semibold text-[#d8d0c5]">{scoreboard.losses}</div>
            <div className="text-[11px] text-[#9c9489]">Losses</div>
          </div>
          <div>
            <div className="text-lg font-semibold text-[#9c9489]">{scoreboard.draws}</div>
            <div className="text-[11px] text-[#9c9489]">Draws</div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onReviewBoard}
            className="flex-1 min-h-[44px] rounded-lg border border-white/15 bg-[#221f1c] px-4 text-xs font-medium text-[#d8d0c5] hover:text-[#f3efe8] transition-colors cursor-pointer whitespace-nowrap"
          >
            Inspect Board
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex-1 min-h-[44px] rounded-lg bg-[#d4a853] px-4 text-xs font-semibold text-[#121110] hover:bg-[#e1b763] transition-colors cursor-pointer whitespace-nowrap"
          >
            Play Again
          </button>
        </div>
      </div>
    </div>
  );
}
