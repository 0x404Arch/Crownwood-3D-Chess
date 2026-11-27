import type { PieceSymbol, Color, Square } from 'chess.js';

export type PieceColor = Color; // 'w' | 'b'
export type PieceType = PieceSymbol; // 'p' | 'n' | 'b' | 'r' | 'q' | 'k'

export type PlayMode = 'vs-computer' | 'user-vs-user';
export type Difficulty = 'casual' | 'club' | 'master';
export type CameraPreset = 'white' | 'black' | 'top' | 'angle';
export type MoveTimerMode = 'stopwatch' | '30s' | '60s';

export type GameStatus =
  | 'active'
  | 'check'
  | 'checkmate'
  | 'stalemate'
  | 'draw'
  | 'resigned'
  | 'timeout';

export interface ScoreboardData {
  wins: number;
  losses: number;
  draws: number;
  streak: number;
}

export interface MaterialEvaluation {
  whitePoints: number;
  blackPoints: number;
  advantage: number; // positive = white ahead, negative = black ahead
  capturedByWhite: PieceType[]; // black pieces captured by white
  capturedByBlack: PieceType[]; // white pieces captured by black
}

export interface MoveRecord {
  moveNumber: number;
  color: PieceColor;
  san: string;
  from: Square;
  to: Square;
  captured?: PieceType;
  promotion?: Extract<PieceType, 'q' | 'r' | 'b' | 'n'>;
  fen: string;
}

export interface PendingPromotion {
  from: Square;
  to: Square;
  color: PieceColor;
}

export interface GameResult {
  outcome: 'win' | 'loss' | 'draw';
  reason: 'checkmate' | 'stalemate' | 'draw' | 'resignation' | 'timeout';
  winner: PieceColor | 'draw';
  materialDiff: number;
}

export interface BoardPieceState {
  id: string;
  square: Square;
  type: PieceType;
  color: PieceColor;
}
