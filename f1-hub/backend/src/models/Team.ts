import type { Driver } from './Driver.js';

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
