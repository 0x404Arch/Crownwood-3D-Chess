import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  ListOrdered,
  Eye,
  Lock,
} from 'lucide-react';
import type {
  CameraPreset,
  Difficulty,
  MaterialEvaluation,
  MoveRecord,
  MoveTimerMode,
  PieceColor,
  PieceType,
  PlayMode,
} from '../types/chess';

interface BottomDockProps {
  activePreset: CameraPreset;
  onSelectPreset: (preset: CameraPreset) => void;
  canUndo: boolean;
  onUndo: () => void;
  canRedo: boolean;
  onRedo: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  playMode: PlayMode;
  difficulty: Difficulty;
  playerColor: PieceColor;
  timerMode: MoveTimerMode;
  onNewGame: (side: PieceColor, difficulty: Difficulty, timerMode: MoveTimerMode) => void;
  onResign: () => void;
  onResetScoreboard: () => void;
  isGameOver: boolean;
  moves: MoveRecord[];
  material: MaterialEvaluation;
  reviewPly: number | null;
  onSelectReviewPly: (ply: number | null) => void;
}

const PIECE_GLYPH: Record<PieceType, string> = {
  q: '♕',
  r: '♖',
  b: '♗',
  n: '♘',
  p: '♙',
  k: '♔',
};

type DrawerTab = 'none' | 'moves' | 'setup';

export function BottomDock({
  activePreset,
  onSelectPreset,
  canUndo,
  onUndo,
  canRedo,
  onRedo,
  soundEnabled,
  onToggleSound,
  playMode,
  difficulty,
  playerColor,
  timerMode,
  onNewGame,
  onResign,
  onResetScoreboard,
  isGameOver,
  moves,
  material,
  reviewPly,
  onSelectReviewPly,
}: BottomDockProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<DrawerTab>('none');
  const [draftDifficulty, setDraftDifficulty] = useState<Difficulty>(difficulty);
  const [draftSide, setDraftSide] = useState<PieceColor>(playerColor);
  const [draftTimerMode, setDraftTimerMode] = useState<MoveTimerMode>(timerMode);
  const [comingSoonHint, setComingSoonHint] = useState(false);
  const moveListScrollRef = useRef<HTMLDivElement | null>(null);
  const activeMoveBtnRef = useRef<HTMLButtonElement | null>(null);

  const activePly = reviewPly ?? moves.length;
  const isReviewing = reviewPly !== null && reviewPly < moves.length;

  useEffect(() => {
    if (activeDrawer !== 'moves') return;
    if (activeMoveBtnRef.current) {
      activeMoveBtnRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else if (moveListScrollRef.current) {
      moveListScrollRef.current.scrollTop = moveListScrollRef.current.scrollHeight;
    }
  }, [activeDrawer, activePly, moves.length]);

  const toggleDrawer = (tab: Exclude<DrawerTab, 'none'>) => {
    setActiveDrawer((prev) => {
      if (prev === tab) return 'none';
      if (tab === 'setup') {
        setDraftDifficulty(difficulty);
        setDraftSide(playerColor);
        setDraftTimerMode(timerMode);
        setComingSoonHint(false);
      }
      return tab;
    });
  };

  // Group moves into pairs [white, black] with 1-based ply indices
  const movePairs: {
    num: number;
    white?: { record: MoveRecord; ply: number };
    black?: { record: MoveRecord; ply: number };
  }[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    movePairs.push({
      num: Math.floor(i / 2) + 1,
      white: { record: moves[i], ply: i + 1 },
      black: moves[i + 1] ? { record: moves[i + 1], ply: i + 2 } : undefined,
    });
  }

  return (
    <div className="pointer-events-none fixed bottom-3 left-0 right-0 z-20 flex flex-col items-center px-3 sm:bottom-5">
      {/* Expandable Drawer (Move Log or Match Setup) */}
      {!collapsed && activeDrawer !== 'none' && (
        <div className="pointer-events-auto mb-2.5 w-full max-w-lg rounded-xl border border-white/10 bg-[#181614]/96 p-4 shadow-2xl">
          {activeDrawer === 'moves' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#f3efe8]">
                    Move History
                  </h2>
                  <p className="text-[11px] text-[#8e867c]">
                    {isReviewing
                      ? `Inspecting ply ${activePly} of ${moves.length}`
                      : 'Tap any move to review the board'}
                  </p>
                </div>
                {isReviewing ? (
                  <button
                    type="button"
                    onClick={() => onSelectReviewPly(null)}
                    className="min-h-[36px] rounded-lg bg-[#d4a853] px-3 text-xs font-semibold text-[#121110] hover:bg-[#e1b763] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Back to Live
                  </button>
                ) : (
                  <span className="font-mono text-xs tabular-nums text-[#9c9489]">
                    {moves.length} {moves.length === 1 ? 'ply' : 'plies'}
                  </span>
                )}
              </div>

              {/* Captured pieces & material tallies */}
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-[#121110] p-2.5 text-xs">
                <div>
                  <div className="text-[#9c9489] mb-1">
                    White captures ({material.whitePoints} pts)
                  </div>
                  <div className="min-h-[20px] text-sm tracking-wide text-[#d4a853]">
                    {material.capturedByWhite.length > 0
                      ? material.capturedByWhite.map((p) => PIECE_GLYPH[p]).join(' ')
                      : 'None'}
                  </div>
                </div>
                <div>
                  <div className="text-[#9c9489] mb-1">
                    Black captures ({material.blackPoints} pts)
                  </div>
                  <div className="min-h-[20px] text-sm tracking-wide text-[#c8bfb4]">
                    {material.capturedByBlack.length > 0
                      ? material.capturedByBlack.map((p) => PIECE_GLYPH[p]).join(' ')
                      : 'None'}
                  </div>
                </div>
              </div>

              {/* Scrollable Interactive Algebraic Move List */}
              <div
                ref={moveListScrollRef}
                className="crownwood-scroll max-h-44 overflow-y-auto pr-1 rounded-lg border border-white/5 bg-[#121110]/70 p-1.5"
              >
                {movePairs.length === 0 ? (
                  <p className="py-5 text-center text-xs text-[#8e867c]">
                    Tap a piece on the board to record the first move.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-0.5 font-mono text-xs tabular-nums">
                    {movePairs.map((pair) => {
                      const whiteActive = pair.white?.ply === activePly;
                      const blackActive = pair.black?.ply === activePly;

                      return (
                        <div
                          key={pair.num}
                          className="grid grid-cols-[36px_1fr_1fr] items-center gap-1 rounded px-1.5 py-0.5 odd:bg-white/[0.02]"
                        >
                          <span className="text-[#8e867c] select-none">{pair.num}.</span>

                          {pair.white ? (
                            <button
                              ref={whiteActive ? activeMoveBtnRef : undefined}
                              type="button"
                              onClick={() =>
                                onSelectReviewPly(
                                  pair.white!.ply === moves.length ? null : pair.white!.ply
                                )
                              }
                              className={`min-h-[34px] text-left rounded px-2 transition-colors cursor-pointer whitespace-nowrap ${
                                whiteActive
                                  ? 'bg-[#d4a853]/20 text-[#d4a853] font-semibold border border-[#d4a853]/40'
                                  : 'text-[#f3efe8] hover:bg-white/10 border border-transparent'
                              }`}
                            >
                              {pair.white.record.san}
                            </button>
                          ) : (
                            <span />
                          )}

                          {pair.black ? (
                            <button
                              ref={blackActive ? activeMoveBtnRef : undefined}
                              type="button"
                              onClick={() =>
                                onSelectReviewPly(
                                  pair.black!.ply === moves.length ? null : pair.black!.ply
                                )
                              }
                              className={`min-h-[34px] text-left rounded px-2 transition-colors cursor-pointer whitespace-nowrap ${
                                blackActive
                                  ? 'bg-[#d4a853]/20 text-[#d4a853] font-semibold border border-[#d4a853]/40'
                                  : 'text-[#c8bfb4] hover:bg-white/10 border border-transparent'
                              }`}
                            >
                              {pair.black.record.san}
                            </button>
                          ) : (
                            <span />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Step-by-Step History Review Controls */}
              {moves.length > 0 && (
                <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onSelectReviewPly(0)}
                    disabled={activePly === 0}
                    title="Jump to starting position"
                    aria-label="Jump to starting position"
                    className="min-h-[40px] flex items-center justify-center rounded-lg border border-white/10 bg-[#121110] text-[#c8bfb4] hover:text-[#f3efe8] hover:bg-white/5 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectReviewPly(Math.max(0, activePly - 1))}
                    disabled={activePly <= 0}
                    title="Previous move"
                    aria-label="Previous move"
                    className="min-h-[40px] flex items-center justify-center rounded-lg border border-white/10 bg-[#121110] text-[#c8bfb4] hover:text-[#f3efe8] hover:bg-white/5 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = activePly + 1;
                      onSelectReviewPly(next >= moves.length ? null : next);
                    }}
                    disabled={activePly >= moves.length}
                    title="Next move"
                    aria-label="Next move"
                    className="min-h-[40px] flex items-center justify-center rounded-lg border border-white/10 bg-[#121110] text-[#c8bfb4] hover:text-[#f3efe8] hover:bg-white/5 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectReviewPly(null)}
                    disabled={!isReviewing}
                    title="Return to live board"
                    aria-label="Return to live board"
                    className="min-h-[40px] flex items-center justify-center rounded-lg border border-white/10 bg-[#121110] text-[#c8bfb4] hover:text-[#f3efe8] hover:bg-white/5 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ChevronsRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <h2 className="text-sm font-semibold text-[#f3efe8]">Match Setup</h2>
                <button
                  type="button"
                  onClick={onResetScoreboard}
                  className="text-xs text-[#9c9489] hover:text-[#f3efe8] transition-colors cursor-pointer"
                >
                  Reset Scoreboard
                </button>
              </div>

              {/* Play Mode Selector */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#b5ada2]">
                  Play Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={playMode === 'vs-computer'}
                    className="min-h-[44px] flex items-center justify-center rounded-lg border border-[#d4a853]/70 bg-[#d4a853]/15 px-3 text-xs font-semibold text-[#f3efe8] whitespace-nowrap"
                  >
                    vs. Computer
                  </button>
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    onClick={() => setComingSoonHint(true)}
                    title="User vs. User mode is reserved for a future update"
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#121110]/80 px-3 text-xs font-medium text-[#7e776e] cursor-not-allowed whitespace-nowrap"
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>User vs. User</span>
                    <span className="text-[10px] text-[#9c9489]">· Soon</span>
                  </button>
                </div>
                {comingSoonHint && (
                  <p className="text-[11px] text-[#9c9489]">
                    User vs. User multiplayer is planned for a future release.
                  </p>
                )}
              </div>

              {/* Player Side */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#b5ada2]">
                  Play As
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['w', 'b'] as PieceColor[]).map((side) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => setDraftSide(side)}
                      className={`min-h-[44px] rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        draftSide === side
                          ? 'border-[#d4a853] bg-[#d4a853]/15 text-[#f3efe8]'
                          : 'border-white/10 bg-[#121110] text-[#a8a095] hover:text-[#f3efe8]'
                      }`}
                    >
                      {side === 'w' ? 'Ivory (White)' : 'Walnut (Black)'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Computer Difficulty */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#b5ada2]">
                  Computer Strength
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['casual', 'club', 'master'] as Difficulty[]).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setDraftDifficulty(level)}
                      className={`min-h-[44px] rounded-lg border px-2 text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                        draftDifficulty === level
                          ? 'border-[#d4a853] bg-[#d4a853]/15 text-[#f3efe8]'
                          : 'border-white/10 bg-[#121110] text-[#a8a095] hover:text-[#f3efe8]'
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#8e867c]">
                  Casual mode enables Undo & Redo move controls.
                </p>
              </div>

              {/* Move Timer */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#b5ada2]">
                  Move Timer
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'stopwatch', label: 'Stopwatch' },
                      { id: '30s', label: '30s Limit' },
                      { id: '60s', label: '60s Limit' },
                    ] as { id: MoveTimerMode; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDraftTimerMode(opt.id)}
                      className={`min-h-[44px] rounded-lg border px-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        draftTimerMode === opt.id
                          ? 'border-[#d4a853] bg-[#d4a853]/15 text-[#f3efe8]'
                          : 'border-white/10 bg-[#121110] text-[#a8a095] hover:text-[#f3efe8]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Primary Actions */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onNewGame(draftSide, draftDifficulty, draftTimerMode);
                    setActiveDrawer('none');
                  }}
                  className="flex-1 min-h-[44px] rounded-lg bg-[#d4a853] px-4 text-xs font-semibold text-[#121110] hover:bg-[#e1b763] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Start New Match
                </button>
                {!isGameOver && moves.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onResign();
                      setActiveDrawer('none');
                    }}
                    className="min-h-[44px] rounded-lg border border-white/15 bg-[#221f1c] px-4 text-xs font-medium text-[#e07a6f] hover:bg-[#2c2623] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Resign
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Collapse / Expand Handle */}
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        className="pointer-events-auto mb-1.5 flex items-center gap-1 rounded-t-lg border border-b-0 border-white/10 bg-[#181614]/92 px-3 py-1 text-[11px] font-medium text-[#b5ada2] hover:text-[#f3efe8] transition-colors cursor-pointer"
        aria-expanded={!collapsed}
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5" />
            <span>Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {/* Main Unified Bottom Control Dock */}
      {!collapsed && (
        <div className="pointer-events-auto flex w-full max-w-[min(900px,96vw)] flex-wrap items-center justify-between gap-1.5 rounded-xl border border-white/10 bg-[#181614]/94 p-1.5 shadow-2xl sm:flex-nowrap sm:gap-2 sm:px-2.5">
          {/* Camera Angle Presets */}
          <div className="flex items-center gap-1 overflow-x-auto">
            <span className="hidden sm:flex items-center pl-1.5 pr-1 text-[#8e867c]" aria-hidden="true">
              <Eye className="w-3.5 h-3.5" />
            </span>
            {(
              [
                { id: 'white', label: 'White' },
                { id: 'black', label: 'Black' },
                { id: 'angle', label: 'Angle' },
                { id: 'top', label: 'Top' },
              ] as { id: CameraPreset; label: string }[]
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => onSelectPreset(cam.id)}
                className={`min-h-[44px] min-w-[44px] rounded-lg px-2.5 sm:px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activePreset === cam.id
                    ? 'bg-[#2b2621] text-[#d4a853] border border-[#d4a853]/40'
                    : 'text-[#c8bfb4] hover:text-[#f3efe8] hover:bg-white/5 border border-transparent'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>

          <div className="hidden sm:block h-6 w-px bg-white/10 shrink-0" />

          {/* Game & Utility Actions */}
          <div className="flex items-center gap-1 ml-auto">
            {difficulty === 'casual' && (
              <>
                <button
                  type="button"
                  onClick={onUndo}
                  disabled={!canUndo}
                  title="Undo last move"
                  aria-label="Undo last move"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#c8bfb4] hover:text-[#f3efe8] hover:bg-white/5 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span className="hidden md:inline">Undo</span>
                </button>
                <button
                  type="button"
                  onClick={onRedo}
                  disabled={!canRedo}
                  title="Redo undone move"
                  aria-label="Redo undone move"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#c8bfb4] hover:text-[#f3efe8] hover:bg-white/5 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCw className="w-4 h-4" />
                  <span className="hidden md:inline">Redo</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onToggleSound}
              title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              aria-pressed={soundEnabled}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg px-2.5 text-xs font-medium text-[#c8bfb4] hover:text-[#f3efe8] hover:bg-white/5 transition-colors cursor-pointer shrink-0"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-[#7e776e]" />}
            </button>

            <button
              type="button"
              onClick={() => toggleDrawer('moves')}
              aria-expanded={activeDrawer === 'moves'}
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeDrawer === 'moves'
                  ? 'bg-[#2b2621] text-[#d4a853] border border-[#d4a853]/40'
                  : 'text-[#c8bfb4] hover:text-[#f3efe8] hover:bg-white/5 border border-transparent'
              }`}
            >
              <ListOrdered className="w-4 h-4" />
              <span className="hidden sm:inline">Moves</span>
            </button>

            <button
              type="button"
              onClick={() => toggleDrawer('setup')}
              aria-expanded={activeDrawer === 'setup'}
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeDrawer === 'setup'
                  ? 'bg-[#d4a853] text-[#121110]'
                  : 'bg-[#26221e] text-[#f3efe8] border border-white/10 hover:border-[#d4a853]/50'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Setup</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
