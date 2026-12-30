import type {
  JolpicaCircuit,
  JolpicaConstructorStanding,
  JolpicaDriverStanding,
  JolpicaQualifyingResult,
  JolpicaRace,
  JolpicaRaceResult,
  OpenF1Driver,
  OpenF1Stint,
} from '../types/api.types';
import type {
  Circuit,
  ConstructorStanding,
  Driver,
  DriverStrategy,
  FastestLap,
  ProgressionSeries,
  QualifyingResult,
  Race,
  RaceResult,
  RaceStatus,
  Season,
  Team,
  TyreCompoundId,
  TyreStint,
} from '../types/f1';
import { toCumulative } from './progression';

const NATIONALITY_TO_FLAG: Record<string, string> = {
  American: 'US',
  Argentine: 'AR',
  Australian: 'AU',
  Austrian: 'AT',
  Belgian: 'BE',
  Brazilian: 'BR',
  British: 'GB',
  Canadian: 'CA',
  Chinese: 'CN',
  Danish: 'DK',
  Dutch: 'NL',
  Finnish: 'FI',
  French: 'FR',
  German: 'DE',
  Indian: 'IN',
  Indonesian: 'ID',
  Irish: 'IE',
  Italian: 'IT',
  Japanese: 'JP',
  Malaysian: 'MY',
  Mexican: 'MX',
  Monegasque: 'MC',
  'New Zealander': 'NZ',
  Polish: 'PL',
  Portuguese: 'PT',
  Russian: 'RU',
  'South African': 'ZA',
  Spanish: 'ES',
  Swedish: 'SE',
  Swiss: 'CH',
  Thai: 'TH',
  Venezuelan: 'VE',
};

const NATIONALITY_TO_COUNTRY: Record<string, string> = {
  American: 'United States',
  Australian: 'Australia',
  Austrian: 'Austria',
  British: 'United Kingdom',
  Canadian: 'Canada',
  Chinese: 'China',
  Dutch: 'Netherlands',
  Finnish: 'Finland',
  French: 'France',
  German: 'Germany',
  Indian: 'India',
  Irish: 'Ireland',
  Italian: 'Italy',
  Japanese: 'Japan',
  Malaysian: 'Malaysia',
  Mexican: 'Mexico',
  Russian: 'Russia',
  Spanish: 'Spain',
  Swiss: 'Switzerland',
};

const JOLPICA_TO_OPENF1_COUNTRY: Record<string, string> = {
  UAE: 'United Arab Emirates',
  UK: 'United Kingdom',
  USA: 'United States',
};

export function mapJolpicaCountryToOpenF1(country: string): string {
  return JOLPICA_TO_OPENF1_COUNTRY[country] ?? country;
}

export function dedupeByDriverId<T extends { driverId: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (!seen.has(item.driverId)) {
      seen.add(item.driverId);
      result.push(item);
    }
  }
  return result;
}

export function nationalityToFlag(nationality: string): string {
  return NATIONALITY_TO_FLAG[nationality] ?? nationality.slice(0, 2).toUpperCase();
}

export function nationalityToCountry(nationality: string): string {
  return NATIONALITY_TO_COUNTRY[nationality] ?? nationality;
}

export function deriveConstructorCode(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9 ]/g, '').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 3) {
    return (words[0][0] + words[1][0] + words[2][0]).toUpperCase();
  }
  if (words.length === 2) {
    return (words[0].slice(0, 2) + words[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 3).toUpperCase();
}

export function formatRaceDateRange(dateStr: string, firstPracticeDate?: string): string {
  const raceDate = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(raceDate.getTime())) {
    return dateStr;
  }

  const startDate = firstPracticeDate
    ? new Date(`${firstPracticeDate}T00:00:00Z`)
    : new Date(raceDate.getTime() - 2 * 24 * 60 * 60 * 1000);

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const endDay = raceDate.getUTCDate();
  const endMonth = months[raceDate.getUTCMonth()];
  const year = raceDate.getUTCFullYear();

  if (Number.isNaN(startDate.getTime())) {
    return `${endDay} ${endMonth} ${year}`;
  }

  const startDay = startDate.getUTCDate();
  const startMonth = months[startDate.getUTCMonth()];

  if (startMonth === endMonth) {
    return `${startDay}–${endDay} ${endMonth} ${year}`;
  }
  return `${startDay} ${startMonth}–${endDay} ${endMonth} ${year}`;
}

function toIsoDateTime(date: string, time?: string): string {
  if (!time) {
    return `${date}T14:00:00Z`;
  }
  return `${date}T${time.endsWith('Z') ? time : `${time}Z`}`;
}

export function formatResultTime(result: JolpicaRaceResult): string {
  if (result.Time?.time) {
    return result.Time.time;
  }
  if (result.status === 'Finished' || result.status.startsWith('+')) {
    return result.status;
  }
  return 'DNF';
}

export function transformRaceResult(result: JolpicaRaceResult): RaceResult {
  return {
    position: Number(result.position),
    driverId: result.Driver.driverId,
    time: formatResultTime(result),
  };
}

export function transformQualifyingResult(q: JolpicaQualifyingResult): QualifyingResult {
  return {
    position: Number(q.position),
    driverId: q.Driver.driverId,
    q1: q.Q1 ?? '—',
    q2: q.Q2 ?? null,
    q3: q.Q3 ?? null,
  };
}

export function extractFastestLap(results: JolpicaRaceResult[]): FastestLap | undefined {
  const fastest = results.find((r) => r.FastestLap?.rank === '1');
  if (!fastest?.FastestLap?.Time?.time) {
    return undefined;
  }
  return {
    driverId: fastest.Driver.driverId,
    time: fastest.FastestLap.Time.time,
    lap: Number(fastest.FastestLap.lap),
  };
}

export function transformScheduleToRaces(
  scheduleRaces: JolpicaRace[],
  winnersByRound: Map<number, JolpicaRaceResult>,
  fullResultsByRound?: Map<number, JolpicaRace>
): Race[] {
  const now = Date.now();

  return scheduleRaces.map((jr) => {
    const roundNum = Number(jr.round);
    const raceIso = toIsoDateTime(jr.date, jr.time);
    const raceMs = new Date(raceIso).getTime();

    const fullRace = fullResultsByRound?.get(roundNum);
    const winnerResult = winnersByRound.get(roundNum);

    let results: RaceResult[] | undefined;
    let fastestLap: FastestLap | undefined;
    let qualifying: QualifyingResult[] | undefined;

    if (fullRace?.Results && fullRace.Results.length > 0) {
      results = dedupeByDriverId(fullRace.Results.map(transformRaceResult));
      fastestLap = extractFastestLap(fullRace.Results);
    } else if (winnerResult) {
      results = [transformRaceResult(winnerResult)];
    }

    if (fullRace?.QualifyingResults && fullRace.QualifyingResults.length > 0) {
      qualifying = dedupeByDriverId(
        fullRace.QualifyingResults.map(transformQualifyingResult)
      );
    }

    let status: RaceStatus = 'upcoming';
    if ((results && results.length > 0) || (!Number.isNaN(raceMs) && raceMs < now - 4 * 60 * 60 * 1000)) {
      status = 'completed';
    }

    const qualifyingIso = jr.Qualifying
      ? toIsoDateTime(jr.Qualifying.date, jr.Qualifying.time)
      : undefined;

    return {
      id: `${jr.season}-${jr.round}-${jr.Circuit.circuitId}`,
      round: roundNum,
      name: jr.raceName,
      country: jr.Circuit.Location.country,
      city: jr.Circuit.Location.locality,
      circuit: jr.Circuit.circuitName,
      date: formatRaceDateRange(jr.date, jr.FirstPractice?.date),
      status,
      sprint: Boolean(jr.Sprint),
      qualifyingDate: qualifyingIso,
      raceDate: raceIso,
      results,
      fastestLap,
      qualifying,
    };
  });
}

export function transformDriverStandings(
  standingsList: JolpicaDriverStanding[],
  polesByDriver: Map<string, number>,
  seasonResults: JolpicaRace[]
): Driver[] {
  // Compute podiums and bestFinish from seasonResults when available
  const podiumsByDriver = new Map<string, number>();
  const bestFinishByDriver = new Map<string, number>();

  for (const race of seasonResults) {
    for (const res of race.Results ?? []) {
      const id = res.Driver.driverId;
      const pos = Number(res.position);
      if (!Number.isNaN(pos) && pos > 0) {
        if (pos <= 3) {
          podiumsByDriver.set(id, (podiumsByDriver.get(id) ?? 0) + 1);
        }
        const prevBest = bestFinishByDriver.get(id);
        if (prevBest === undefined || pos < prevBest) {
          bestFinishByDriver.set(id, pos);
        }
      }
    }
  }

  const seenDriverIds = new Set<string>();
  const uniqueStandings: JolpicaDriverStanding[] = [];
  for (const entry of standingsList) {
    const id = entry.Driver.driverId;
    if (!seenDriverIds.has(id)) {
      seenDriverIds.add(id);
      uniqueStandings.push(entry);
    }
  }

  return uniqueStandings.map((entry) => {
    const id = entry.Driver.driverId;
    const wins = Number(entry.wins);
    const bestFromResults = bestFinishByDriver.get(id);
    const bestFinish = bestFromResults ?? (wins > 0 ? 1 : Number(entry.position) || 20);

    return {
      id,
      name: `${entry.Driver.givenName} ${entry.Driver.familyName}`,
      number: Number(entry.Driver.permanentNumber ?? 0),
      nationality: entry.Driver.nationality,
      flag: nationalityToFlag(entry.Driver.nationality),
      team: entry.Constructors[0]?.name ?? 'Independent',
      points: Number(entry.points),
      wins,
      podiums: podiumsByDriver.get(id) ?? wins,
      poles: polesByDriver.get(id) ?? 0,
      bestFinish,
    };
  });
}

export function transformConstructorStandings(
  constructorList: JolpicaConstructorStanding[],
  drivers: Driver[]
): ConstructorStanding[] {
  return constructorList.map((entry) => {
    const c = entry.Constructor;
    const teamDrivers = drivers.filter((d) => d.team === c.name);
    const podiums = teamDrivers.reduce((sum, d) => sum + d.podiums, 0);
    const poles = teamDrivers.reduce((sum, d) => sum + d.poles, 0);

    const team: Team = {
      id: c.constructorId,
      name: c.name,
      code: deriveConstructorCode(c.name),
      country: nationalityToCountry(c.nationality),
      engine: c.nationality,
    };

    return {
      ...team,
      drivers: teamDrivers,
      points: Number(entry.points),
      wins: Number(entry.wins),
      podiums,
      poles,
    };
  });
}

export function transformCircuits(
  jolpicaCircuits: JolpicaCircuit[],
  seasonResults: JolpicaRace[]
): Circuit[] {
  const lapsByCircuitId = new Map<string, number>();
  for (const race of seasonResults) {
    const winnerLaps = Number(race.Results?.[0]?.laps ?? 0);
    if (winnerLaps > 0) {
      lapsByCircuitId.set(race.Circuit.circuitId, winnerLaps);
    }
  }

  return jolpicaCircuits.map((c) => ({
    id: c.circuitId,
    name: c.circuitName,
    country: c.Location.country,
    city: c.Location.locality,
    length: 0,
    corners: 0,
    lapRecord: null,
    layout: [],
    laps: lapsByCircuitId.get(c.circuitId) ?? 0,
    distance: 0,
  }));
}

export function buildSeasonMeta(year: number, races: Race[]): Season {
  return {
    year,
    totalRounds: races.filter((r) => r.status !== 'cancelled').length || races.length,
  };
}

export function buildProgressionSeries(
  standings: Driver[],
  raceResults: JolpicaRace[],
  sprintResults: JolpicaRace[]
): ProgressionSeries[] {
  if (raceResults.length === 0 || standings.length === 0) {
    return [];
  }

  // Sort completed rounds ascending
  const rounds = [...new Set(raceResults.map((r) => Number(r.round)))].sort((a, b) => a - b);
  const topContenders = standings.slice(0, 7);

  return topContenders.map((driver) => {
    const points = rounds.map((roundNum) => {
      const gp = raceResults.find((r) => Number(r.round) === roundNum);
      const sp = sprintResults.find((r) => Number(r.round) === roundNum);
      const gpPts = Number(
        gp?.Results?.find((res) => res.Driver.driverId === driver.id)?.points ?? 0
      );
      const spPts = Number(
        sp?.SprintResults?.find((res) => res.Driver.driverId === driver.id)?.points ?? 0
      );
      return gpPts + spPts;
    });

    return {
      driverId: driver.id,
      points,
      cumulative: toCumulative(points),
    };
  });
}

function normalizeCompound(compound: string | null): TyreCompoundId {
  switch ((compound ?? '').toUpperCase()) {
    case 'SOFT':
      return 'soft';
    case 'MEDIUM':
      return 'medium';
    case 'HARD':
      return 'hard';
    case 'INTERMEDIATE':
      return 'intermediate';
    case 'WET':
      return 'wet';
    default:
      return 'medium';
  }
}

export function transformOpenF1StintsToStrategies(
  stints: OpenF1Stint[],
  openF1Drivers: OpenF1Driver[],
  jolpicaDrivers: Driver[]
): DriverStrategy[] {
  if (stints.length === 0) {
    return [];
  }

  const byDriverNumber = new Map<number, OpenF1Stint[]>();
  for (const stint of stints) {
    const list = byDriverNumber.get(stint.driver_number) ?? [];
    list.push(stint);
    byDriverNumber.set(stint.driver_number, list);
  }

  const strategies: DriverStrategy[] = [];

  for (const [driverNumber, driverStints] of byDriverNumber.entries()) {
    const of1Driver = openF1Drivers.find((d) => d.driver_number === driverNumber);
    const matched =
      jolpicaDrivers.find((d) => d.number === driverNumber) ??
      (of1Driver
        ? jolpicaDrivers.find(
            (d) =>
              d.name.toLowerCase().includes(of1Driver.last_name.toLowerCase()) ||
              d.id.toLowerCase() === of1Driver.last_name.toLowerCase()
          )
        : undefined);

    if (!matched) {
      continue;
    }

    const sortedStints = [...driverStints].sort((a, b) => a.stint_number - b.stint_number);
    const mapped: TyreStint[] = sortedStints
      .map((s) => {
        const end = s.lap_end ?? s.lap_start;
        const laps = Math.max(1, end - s.lap_start + 1);
        return {
          compound: normalizeCompound(s.compound),
          laps,
        };
      })
      .filter((s) => s.laps > 0);

    if (mapped.length > 0) {
      strategies.push({
        driverId: matched.id,
        stints: mapped,
      });
    }
  }

  return strategies;
}
