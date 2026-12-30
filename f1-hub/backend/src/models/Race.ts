import type { FastestLap, QualifyingResult, RaceResult } from './RaceResult.js';

export type RaceStatus = 'completed' | 'upcoming' | 'cancelled';

export interface Race {
  id: string;
  round: number | null;
  season: number;
  name: string;
  country: string;
  city: string;
  circuit: string;
  date: string;
  status: RaceStatus;
  sprint?: boolean;
  qualifyingDate?: string;
  raceDate: string;
  results?: RaceResult[];
  fastestLap?: FastestLap;
  qualifying?: QualifyingResult[];
}
