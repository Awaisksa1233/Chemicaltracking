export type Lang = "en" | "ar";
export type Role = "owner" | "business_manager" | "operations_manager" | "supervisor" | "team_leader" | "crew";
export type Shift = "opening" | "closing";
export type ProgramId = "p1" | "p2" | "p3";
export type StageId = "pre-soak" | "foam" | "wash" | "wax" | "drying" | "protection";
export type ProgramCounts = Record<ProgramId, number>;

export interface Program {
  id: ProgramId;
  nameEn: string;
  nameAr: string;
  color: string;
}

export interface Chemical {
  id: string;
  nameEn: string;
  nameAr: string;
  stage: StageId;
  leadTime: number;
  safetyDays: number;
  /** Target litres per car for programs that use this chemical. */
  dose: number;
  programs: Record<ProgramId, boolean>;
}

export interface Tank {
  id: string;
  chemId: string;
  capacity: number;
  currentLitres: number;
}

/**
 * A cycle runs from one refill to the next. `openingL` is the level just before
 * the refill, `refillL` what was added. Open cycles have no `end`.
 */
export interface Cycle {
  id: string;
  tankId: string;
  start: string;
  openingL: number;
  refillL: number;
  refilledBy: string;
  /** Picture taken at the refill that started this cycle, as a data URL. */
  photo?: string;
  end?: string;
  closingL?: number;
  cars?: ProgramCounts;
  expectedL?: number;
  /** Only a total was entered, so the per-program split in `cars` is an estimate. */
  totalOnly?: boolean;
  /** PLC car counters (running totals per program) at the refill that started this cycle. */
  counterStart?: ProgramCounts;
  /** PLC car counters at the refill that closed this cycle; `cars` is the difference from `counterStart`. */
  counterEnd?: ProgramCounts;
}

export interface Reading {
  tankId: string;
  date: string;
  shift: Shift;
  litres: number;
}

export interface CarDay {
  date: string;
  cars: ProgramCounts;
  confirmed: boolean;
  note: string;
  photo?: string;
}

export type AlertType = "critical" | "low" | "reorder" | "kDrift" | "loss" | "missed";
export type Severity = "high" | "medium" | "low";
export type AlertStatus = "open" | "acknowledged" | "resolved";

export interface Alert {
  id: string;
  type: AlertType;
  tankId: string;
  severity: Severity;
  status: AlertStatus;
  date: string;
  /** Number shown with the alert text (k value, or % over expected). */
  value?: number;
  shift?: Shift;
  note: string;
  /** Resolved because the condition cleared, not by a person. */
  auto?: boolean;
}

export interface Data {
  today: string;
  chemicals: Chemical[];
  tanks: Tank[];
  cycles: Cycle[];
  readings: Reading[];
  carDays: CarDay[];
  alerts: Alert[];
}
