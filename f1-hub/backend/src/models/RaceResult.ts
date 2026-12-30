export interface RaceResult {
  position: number;
  driverId: string;
  time: string;
  points?: number;
  status?: string;
}

export interface QualifyingResult {
  position: number;
  driverId: string;
  q1: string;
  q2: string | null;
  q3: string | null;
}

export interface FastestLap {
  driverId: string;
  time: string;
  lap: number;
}
