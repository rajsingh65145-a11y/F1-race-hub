export interface Driver {
  id: string;
  name: string;
  number: number;
  nationality: string;
  flag: string;
  team: string;
  points: number;
  wins: number;
  podiums: number;
  poles: number;
  bestFinish: number;
}

export interface Team {
  id: string;
  name: string;
  code: string;
  country: string;
  engine: string;
}

export interface ConstructorStanding extends Team {
  drivers: Driver[];
  points: number;
  wins: number;
  podiums: number;
  poles: number;
}

export type TyreCompoundId = 'soft' | 'medium' | 'hard' | 'intermediate' | 'wet';
export type TyreType = 'dry' | 'wet';

export interface TyreCompound {
  id: TyreCompoundId;
  letter: string;
  name: string;
  color: string;
  type: TyreType;
  grip: number;
  durability: number;
  description: string;
}

export type RaceStatus = 'completed' | 'upcoming' | 'cancelled';

export interface RaceResult {
  position: number;
  driverId: string;
  time: string;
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

export interface TyreStint {
  compound: TyreCompoundId;
  laps: number;
}

export interface DriverStrategy {
  driverId: string;
  stints: TyreStint[];
}

export interface Race {
  id: string;
  round: number | null;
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
  strategies?: DriverStrategy[];
  qualifying?: QualifyingResult[];
}

export interface Season {
  year: number;
  totalRounds: number;
}

export type TrackPoint = [number, number];

export interface LapRecord {
  time: string;
  driver: string;
  year: number;
}

export interface CircuitData {
  id: string;
  name: string;
  country: string;
  city: string;
  length: number;
  corners: number;
  lapRecord: LapRecord | null;
  layout: TrackPoint[];
}

export interface Circuit extends CircuitData {
  laps: number;
  distance: number;
}

export interface ProgressionSeries {
  driverId: string;
  points: number[];
  cumulative: number[];
}

export type RaceEventType = 'start' | 'pit' | 'retire' | 'fastest' | 'lead' | 'finish';

export interface RaceEvent {
  lap: number;
  type: RaceEventType;
  driverId: string | null;
  detail: TyreCompoundId | number | null;
}

export interface SimCar {
  driverId: string;
  grid: number;
  pace: number;
  stints: TyreStint[];
  stintIndex: number;
  tyre: TyreCompoundId;
  tyreAge: number;
  stops: number;
  justPitted: boolean;
  totalTime: number;
  lastLap: number | null;
  retiresAfterLap: number | null;
  retired: boolean;
  retiredLap: number | null;
}

export interface ClassifiedCar extends SimCar {
  position: number;
  gapToLeader: number | null;
  interval: number | null;
}

export interface SimFastestLap {
  driverId: string;
  time: number;
  lap: number;
}

export interface RaceSimulationState {
  lap: number;
  totalLaps: number;
  cars: SimCar[];
  events: RaceEvent[];
  fastestLap: SimFastestLap | null;
}

export type SearchEntryType = 'driver' | 'team' | 'race' | 'circuit';

export interface SearchEntry {
  id: string;
  type: SearchEntryType;
  title: string;
  subtitle: string;
  path: string;
  keywords: string;
}
