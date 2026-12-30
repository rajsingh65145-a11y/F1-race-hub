import { fetchBackendData, type FetchJsonOptions } from './apiConfig';
import type {
  JolpicaCircuit,
  JolpicaConstructorStanding,
  JolpicaDriverStanding,
  JolpicaRace,
  JolpicaResponse,
  JolpicaSeason,
} from '../../types/api.types';

const PAGE_LIMIT = 100;

async function fetchJolpicaFromBackend(
  path: string,
  options?: FetchJsonOptions
): Promise<JolpicaResponse> {
  const data = await fetchBackendData<JolpicaResponse>(path, options);
  if (!data || !data.MRData) {
    throw new Error(`Invalid Jolpica response from backend for ${path}`);
  }
  return data;
}

async function fetchAllRacePages(
  basePath: string,
  season: number | 'current',
  options?: FetchJsonOptions
): Promise<{ season: string; races: JolpicaRace[] }> {
  const buildPath = (offset: number) =>
    `${basePath}?season=${season}&limit=${PAGE_LIMIT}&offset=${offset}`;

  const first = await fetchJolpicaFromBackend(buildPath(0), options);
  const total = Number(first.MRData.total ?? '0');
  const resolvedSeason = first.MRData.RaceTable?.season ?? '';
  const allRaces: JolpicaRace[] = [...(first.MRData.RaceTable?.Races ?? [])];

  if (total <= PAGE_LIMIT) {
    return { season: resolvedSeason, races: allRaces };
  }

  for (let offset = PAGE_LIMIT; offset < total; offset += PAGE_LIMIT) {
    const page = await fetchJolpicaFromBackend(buildPath(offset), options);
    const pageRaces = page.MRData.RaceTable?.Races ?? [];
    for (const incoming of pageRaces) {
      const existing = allRaces.find((r) => r.round === incoming.round);
      if (existing) {
        if (incoming.Results) {
          existing.Results = [...(existing.Results ?? []), ...incoming.Results];
        }
        if (incoming.QualifyingResults) {
          existing.QualifyingResults = [
            ...(existing.QualifyingResults ?? []),
            ...incoming.QualifyingResults,
          ];
        }
        if (incoming.SprintResults) {
          existing.SprintResults = [
            ...(existing.SprintResults ?? []),
            ...incoming.SprintResults,
          ];
        }
      } else {
        allRaces.push(incoming);
      }
    }
  }

  return { season: resolvedSeason, races: allRaces };
}

export async function getAvailableSeasons(
  options?: FetchJsonOptions
): Promise<number[]> {
  const data = await fetchJolpicaFromBackend('/f1/seasons', options);
  const seasons: JolpicaSeason[] = data.MRData.SeasonTable?.Seasons ?? [];
  return seasons
    .map((s) => Number(s.season))
    .filter((y) => !Number.isNaN(y))
    .sort((a, b) => b - a);
}

export async function getSeasonSchedule(
  season: number | 'current' = 'current',
  options?: FetchJsonOptions
): Promise<{ seasonYear: number; races: JolpicaRace[] }> {
  const data = await fetchJolpicaFromBackend(
    `/f1/calendar?season=${season}`,
    options
  );
  const races = data.MRData.RaceTable?.Races ?? [];
  const resolvedSeason = data.MRData.RaceTable?.season;
  const fallbackYear = races[0]?.season
    ? Number(races[0].season)
    : new Date().getUTCFullYear();
  return {
    seasonYear: resolvedSeason ? Number(resolvedSeason) : fallbackYear,
    races,
  };
}

export async function getDriverStandings(
  season: number | 'current' = 'current',
  options?: FetchJsonOptions
): Promise<{ seasonYear: number; round: number; standings: JolpicaDriverStanding[] }> {
  const data = await fetchJolpicaFromBackend(
    `/f1/standings/drivers?season=${season}`,
    options
  );
  const list = data.MRData.StandingsTable?.StandingsLists?.[0];
  return {
    seasonYear: Number(list?.season ?? data.MRData.StandingsTable?.season ?? 0),
    round: Number(list?.round ?? 0),
    standings: list?.DriverStandings ?? [],
  };
}

export async function getConstructorStandings(
  season: number | 'current' = 'current',
  options?: FetchJsonOptions
): Promise<{
  seasonYear: number;
  round: number;
  standings: JolpicaConstructorStanding[];
}> {
  const data = await fetchJolpicaFromBackend(
    `/f1/standings/constructors?season=${season}`,
    options
  );
  const list = data.MRData.StandingsTable?.StandingsLists?.[0];
  return {
    seasonYear: Number(list?.season ?? data.MRData.StandingsTable?.season ?? 0),
    round: Number(list?.round ?? 0),
    standings: list?.ConstructorStandings ?? [],
  };
}

export async function getSeasonCircuits(
  season: number | 'current' = 'current',
  options?: FetchJsonOptions
): Promise<JolpicaCircuit[]> {
  const data = await fetchJolpicaFromBackend(
    `/f1/circuits?season=${season}`,
    options
  );
  return data.MRData.CircuitTable?.Circuits ?? [];
}

export async function getSeasonWinners(
  season: number | 'current' = 'current',
  options?: FetchJsonOptions
): Promise<JolpicaRace[]> {
  const data = await fetchJolpicaFromBackend(
    `/f1/winners?season=${season}`,
    options
  );
  return data.MRData.RaceTable?.Races ?? [];
}

export async function getSeasonPoles(
  season: number | 'current' = 'current',
  options?: FetchJsonOptions
): Promise<JolpicaRace[]> {
  const data = await fetchJolpicaFromBackend(
    `/f1/poles?season=${season}`,
    options
  );
  return data.MRData.RaceTable?.Races ?? [];
}

export async function getSeasonResults(
  season: number | 'current' = 'current',
  options?: FetchJsonOptions
): Promise<JolpicaRace[]> {
  const { races } = await fetchAllRacePages('/f1/results', season, options);
  return races;
}

export async function getSeasonSprintResults(
  season: number | 'current' = 'current',
  options?: FetchJsonOptions
): Promise<JolpicaRace[]> {
  const { races } = await fetchAllRacePages('/f1/sprint', season, options);
  return races;
}

export async function getRoundRaceResults(
  season: number | 'current',
  round: number,
  options?: FetchJsonOptions
): Promise<JolpicaRace | null> {
  const data = await fetchJolpicaFromBackend(
    `/f1/races/${round}/results?season=${season}`,
    options
  );
  return data.MRData.RaceTable?.Races?.[0] ?? null;
}

export async function getRoundQualifyingResults(
  season: number | 'current',
  round: number,
  options?: FetchJsonOptions
): Promise<JolpicaRace | null> {
  const data = await fetchJolpicaFromBackend(
    `/f1/races/${round}/qualifying?season=${season}`,
    options
  );
  return data.MRData.RaceTable?.Races?.[0] ?? null;
}

export async function getRoundSprintResults(
  season: number | 'current',
  round: number,
  options?: FetchJsonOptions
): Promise<JolpicaRace | null> {
  const data = await fetchJolpicaFromBackend(
    `/f1/races/${round}/sprint?season=${season}`,
    options
  );
  return data.MRData.RaceTable?.Races?.[0] ?? null;
}
