// ===== Jolpica (Ergast-compatible) API Response Types =====

export interface JolpicaDriver {
  driverId: string;
  permanentNumber?: string;
  code?: string;
  url?: string;
  givenName: string;
  familyName: string;
  dateOfBirth?: string;
  nationality: string;
}

export interface JolpicaConstructor {
  constructorId: string;
  url?: string;
  name: string;
  nationality: string;
}

export interface JolpicaLocation {
  lat: string;
  long: string;
  locality: string;
  country: string;
}

export interface JolpicaCircuit {
  circuitId: string;
  url?: string;
  circuitName: string;
  Location: JolpicaLocation;
}

export interface JolpicaSessionDateTime {
  date: string;
  time?: string;
}

export interface JolpicaFastestLap {
  rank?: string;
  lap: string;
  Time?: {
    time: string;
  };
  AverageSpeed?: {
    units: string;
    speed: string;
  };
}

export interface JolpicaRaceResult {
  number: string;
  position: string;
  positionText: string;
  points: string;
  Driver: JolpicaDriver;
  Constructor: JolpicaConstructor;
  grid: string;
  laps: string;
  status: string;
  Time?: {
    millis?: string;
    time: string;
  };
  FastestLap?: JolpicaFastestLap;
}

export interface JolpicaQualifyingResult {
  number: string;
  position: string;
  Driver: JolpicaDriver;
  Constructor: JolpicaConstructor;
  Q1?: string;
  Q2?: string;
  Q3?: string;
}

export interface JolpicaSprintResult {
  number: string;
  position: string;
  positionText: string;
  points: string;
  Driver: JolpicaDriver;
  Constructor: JolpicaConstructor;
  grid: string;
  laps: string;
  status: string;
  Time?: {
    millis?: string;
    time: string;
  };
}

export interface JolpicaRace {
  season: string;
  round: string;
  url?: string;
  raceName: string;
  Circuit: JolpicaCircuit;
  date: string;
  time?: string;
  FirstPractice?: JolpicaSessionDateTime;
  SecondPractice?: JolpicaSessionDateTime;
  ThirdPractice?: JolpicaSessionDateTime;
  Qualifying?: JolpicaSessionDateTime;
  Sprint?: JolpicaSessionDateTime;
  SprintQualifying?: JolpicaSessionDateTime;
  Results?: JolpicaRaceResult[];
  QualifyingResults?: JolpicaQualifyingResult[];
  SprintResults?: JolpicaSprintResult[];
}

export interface JolpicaDriverStanding {
  position: string;
  positionText: string;
  points: string;
  wins: string;
  Driver: JolpicaDriver;
  Constructors: JolpicaConstructor[];
}

export interface JolpicaConstructorStanding {
  position: string;
  positionText: string;
  points: string;
  wins: string;
  Constructor: JolpicaConstructor;
}

export interface JolpicaStandingsList {
  season: string;
  round: string;
  DriverStandings?: JolpicaDriverStanding[];
  ConstructorStandings?: JolpicaConstructorStanding[];
}

export interface JolpicaSeason {
  season: string;
  url?: string;
}

export interface JolpicaMRData {
  xmlns?: string;
  series?: string;
  url?: string;
  limit: string;
  offset: string;
  total: string;
  RaceTable?: {
    season?: string;
    round?: string;
    Races: JolpicaRace[];
  };
  StandingsTable?: {
    season?: string;
    round?: string;
    StandingsLists: JolpicaStandingsList[];
  };
  CircuitTable?: {
    season?: string;
    Circuits: JolpicaCircuit[];
  };
  DriverTable?: {
    season?: string;
    Drivers: JolpicaDriver[];
  };
  ConstructorTable?: {
    season?: string;
    Constructors: JolpicaConstructor[];
  };
  SeasonTable?: {
    Seasons: JolpicaSeason[];
  };
}

export interface JolpicaResponse {
  MRData: JolpicaMRData;
}

// ===== OpenF1 API Response Types =====

export interface OpenF1Session {
  session_key: number;
  session_name: string;
  session_type: string;
  date_start: string;
  date_end: string;
  gmt_offset: string;
  meeting_key: number;
  location: string;
  country_name: string;
  country_code: string;
  circuit_key: number;
  circuit_short_name: string;
  year: number;
}

export interface OpenF1Driver {
  driver_number: number;
  broadcast_name: string;
  full_name: string;
  name_acronym: string;
  team_name: string;
  team_colour: string;
  first_name: string;
  last_name: string;
  headshot_url: string | null;
  country_code: string | null;
  session_key: number;
  meeting_key: number;
}

export interface OpenF1Position {
  date: string;
  driver_number: number;
  meeting_key: number;
  position: number;
  session_key: number;
}

export interface OpenF1Interval {
  date: string;
  driver_number: number;
  gap_to_leader: number | string | null;
  interval: number | string | null;
  meeting_key: number;
  session_key: number;
}

export interface OpenF1Lap {
  date_start: string | null;
  driver_number: number;
  duration_sector_1: number | null;
  duration_sector_2: number | null;
  duration_sector_3: number | null;
  i1_speed: number | null;
  i2_speed: number | null;
  is_pit_out_lap: boolean;
  lap_duration: number | null;
  lap_number: number;
  meeting_key: number;
  session_key: number;
  st_speed: number | null;
}

export interface OpenF1Pit {
  date: string;
  driver_number: number;
  lap_number: number;
  meeting_key: number;
  pit_duration: number | null;
  session_key: number;
}

export interface OpenF1Stint {
  compound: string | null;
  driver_number: number;
  lap_end: number | null;
  lap_start: number;
  meeting_key: number;
  session_key: number;
  stint_number: number;
  tyre_age_at_start: number;
}

export interface OpenF1RaceControl {
  category: string;
  date: string;
  driver_number: number | null;
  flag: string | null;
  lap_number: number | null;
  meeting_key: number;
  message: string;
  scope: string | null;
  sector: number | null;
  session_key: number;
}

export interface OpenF1Weather {
  air_temperature: number;
  date: string;
  humidity: number;
  meeting_key: number;
  pressure: number;
  rainfall: number;
  session_key: number;
  track_temperature: number;
  wind_direction: number;
  wind_speed: number;
}

export interface OpenF1CarData {
  brake: number;
  date: string;
  driver_number: number;
  drs: number;
  meeting_key: number;
  n_gear: number;
  rpm: number;
  session_key: number;
  speed: number;
  throttle: number;
}
