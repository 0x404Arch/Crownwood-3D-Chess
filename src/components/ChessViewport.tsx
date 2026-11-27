import { useEffect, useRef, useState } from 'react';
import type { Chess, Move, Square } from 'chess.js';
import { ChessSceneManager, type SceneVisualState } from '../three/ChessSceneManager';
import type { CameraPreset } from '../types/chess';

interface ChessViewportProps {
  chess: Chess;
  boardVersion: number;
  lastMoveDetail: Move | null;
  visualState: SceneVisualState;
  cameraPresetRequest: { preset: CameraPreset; seq: number };
  onSquareTap: (square: Square) => void;
}

export function ChessViewport({
  chess,
  boardVersion,
  lastMoveDetail,
  visualState,
  cameraPresetRequest,
  onSquareTap,
}: ChessViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<ChessSceneManager | null>(null);
  const onSquareTapRef = useRef(onSquareTap);
  onSquareTapRef.current = onSquareTap;

  const [contextLost, setContextLost] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Initialize WebGL scene once on mount
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    try {
      const manager = new ChessSceneManager(
        container,
        {
          onSquareTap: (sq) => onSquareTapRef.current(sq),
          onContextLost: (lost) => setContextLost(lost),
        },
        cameraPresetRequest.preset
      );
      managerRef.current = manager;
      manager.syncBoard(chess, null);
      manager.updateVisualState(visualState);

      return () => {
        manager.dispose();
        managerRef.current = null;
      };
    } catch {
      setWebglUnavailable(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync board pieces whenever a move, undo, or reset happens
  useEffect(() => {
    managerRef.current?.syncBoard(chess, lastMoveDetail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardVersion]);

  // Sync selection highlights, legal moves, last move & check rings
  useEffect(() => {
    managerRef.current?.updateVisualState(visualState);
  }, [visualState]);

  // Smooth camera preset transitions
  useEffect(() => {
    if (cameraPresetRequest.seq === 0) return;
    managerRef.current?.setCameraPreset(cameraPresetRequest.preset);
  }, [cameraPresetRequest]);

  if (webglUnavailable) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#121110] p-6 text-center">
        <div className="max-w-sm space-y-2 border border-white/10 bg-[#1a1816] rounded-xl p-6">
          <h2 className="font-display text-2xl font-semibold text-[#f3efe8]">
            3D Viewport Unavailable
          </h2>
          <p className="text-sm text-[#a8a095]">
            WebGL graphics acceleration could not be initialized on this browser. Please enable hardware acceleration and reload.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      <div
        ref={mountRef}
        className="w-full h-full touch-none select-none cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D Staunton chessboard"
      />
      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#121110]/90 p-6 text-center">
          <div className="max-w-xs space-y-2 border border-white/10 bg-[#1c1a17] rounded-xl p-5">
            <p className="font-display text-xl font-semibold text-[#f3efe8]">
              Restoring 3D Graphics
            </p>
            <p className="text-xs text-[#a8a095]">
              The graphics context was interrupted. Waiting for recovery...
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
