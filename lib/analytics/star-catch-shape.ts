export const STAFF_BOARD_LIMIT = 100;
export const RUNS_PAGE = 1000;
export const RUNS_CAP = 50_000;

export interface StaffBoardRow {
  rank: number;
  name: string;
  score: number;
  finishedAt: string;
  customerId: string | null;
}

export interface StaffBoard {
  rows: StaffBoardRow[];
  players: number;
}

export interface KeptOff {
  olderRules: number;
  blocked: number;
  hidden: number;
  flagged: number;
}

export interface PlayCounts {
  rounds: number;
  customers: number;
  guests: number;
  keptOff: KeptOff;
}

export type StarCatchFigures =
  | {
      state: "ready";
      week: StaffBoard;
      allTime: StaffBoard;
      played: { week: PlayCounts; allTime: PlayCounts };
      weekStartsAt: string;
      weekResetsAt: string;
      capped: { week: boolean; allTime: boolean };
    }
  | { state: "missing" };
