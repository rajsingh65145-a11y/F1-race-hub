import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  getAvailableSeasons,
  getConstructorStandings,
  getDriverStandings,
  getRoundQualifyingResults,
  getRoundRaceResults,
  getRoundSprintResults,
  getSeasonCircuits,
  getSeasonPoles,
  getSeasonResults,
  getSeasonSchedule,
  getSeasonSprintResults,
  getSeasonWinners,
} from '../services/api/jolpica';
import {
  getOpenF1Drivers,
  getOpenF1Sessions,
  getOpenF1Stints,
} from '../services/api/openf1';
import {
  buildProgressionSeries,
  buildSeasonMeta,
  dedupeByDriverId,
  extractFastestLap,
  mapJolpicaCountryToOpenF1,
  transformCircuits,
  transformConstructorStandings,
  transformDriverStandings,
  transformOpenF1StintsToStrategies,
  transformQualifyingResult,
  transformRaceResult,
  transformScheduleToRaces,
} from '../utils/dataTransformers';
import type { JolpicaRace, JolpicaRaceResult } from '../types/api.types';
import type {
  Circuit,
  ConstructorStanding,
  Driver,
  ProgressionSeries,
  Race,
  Season,
  Team,
} from '../types/f1';

export interface F1DataContextValue {
  loading: boolean;
  error: string | null;
  seasonYear: number;
  availableSeasons: number[];
  setSeasonYear: (year: number | 'current') => void;
  refresh: () => void;

  season: Season;
  drivers: Driver[];
  standings: Driver[];
  teams: Team[];
  constructorStandings: ConstructorStanding[];
  races: Race[];
  circuits: Circuit[];
  progression: ProgressionSeries[];

  resultsLoading: boolean;
  resultsLoaded: boolean;
  ensureSeasonResults: () => Promise<void>;
  loadRaceDetails: (raceId: string) => Promise<Race | null>;
}

export const F1DataContext = createContext<F1DataContextValue | null>(null);

export function F1DataProvider({ children }: { children: ReactNode }) {
  const [requestedSeason, setRequestedSeason] = useState<number | 'current'>('current');
  const [seasonYear, setResolvedSeasonYear] = useState<number>(new Date().getUTCFullYear());
  const [availableSeasons, setAvailableSeasons] = useState<number[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [constructorStandings, setConstructorStandings] = useState<ConstructorStanding[]>([]);
  const [races, setRaces] = useState<Race[]>([]);
  const [circuits, setCircuits] = useState<Circuit[]>([]);
  const [progression, setProgression] = useState<ProgressionSeries[]>([]);

  const [resultsLoading, setResultsLoading] = useState(false);
  const [resultsLoaded, setResultsLoaded] = useState(false);
  const seasonResultsCacheRef = useRef<{
    year: number;
    raceResults: JolpicaRace[];
    sprintResults: JolpicaRace[];
  } | null>(null);
  const polesByDriverRef = useRef<Map<string, number>>(new Map());
  const rawDriverStandingsRef = useRef<
    Awaited<ReturnType<typeof getDriverStandings>>['standings']
  >([]);
  const rawConstructorStandingsRef = useRef<
    Awaited<ReturnType<typeof getConstructorStandings>>['standings']
  >([]);
  const rawCircuitsRef = useRef<Awaited<ReturnType<typeof getSeasonCircuits>>>([]);

  const [reloadTick, setReloadTick] = useState(0);

  const refresh = useCallback(() => {
    seasonResultsCacheRef.current = null;
    setResultsLoaded(false);
    setReloadTick((t) => t + 1);
  }, []);

  const setSeasonYear = useCallback((year: number | 'current') => {
    seasonResultsCacheRef.current = null;
    setResultsLoaded(false);
    setRequestedSeason(year);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadCore() {
      setLoading(true);
      setError(null);

      try {
        const [scheduleRes, driverRes, constructorRes, circuitsRes, winnersRes, polesRes, seasonsList] =
          await Promise.all([
            getSeasonSchedule(requestedSeason, { signal: controller.signal }),
            getDriverStandings(requestedSeason, { signal: controller.signal }),
            getConstructorStandings(requestedSeason, { signal: controller.signal }),
            getSeasonCircuits(requestedSeason, { signal: controller.signal }),
            getSeasonWinners(requestedSeason, { signal: controller.signal }),
            getSeasonPoles(requestedSeason, { signal: controller.signal }),
            getAvailableSeasons({ signal: controller.signal }).catch(() => []),
          ]);

        if (!active) return;

        const resolvedYear =
          scheduleRes.seasonYear ||
          driverRes.seasonYear ||
          new Date().getUTCFullYear();

        const polesByDriver = new Map<string, number>();
        for (const race of polesRes) {
          const poleDriverId = race.QualifyingResults?.[0]?.Driver.driverId;
          if (poleDriverId) {
            polesByDriver.set(poleDriverId, (polesByDriver.get(poleDriverId) ?? 0) + 1);
          }
        }
        polesByDriverRef.current = polesByDriver;
        rawDriverStandingsRef.current = driverRes.standings;
        rawConstructorStandingsRef.current = constructorRes.standings;
        rawCircuitsRef.current = circuitsRes;

        const winnersByRound = new Map<number, JolpicaRaceResult>();
        for (const race of winnersRes) {
          const winner = race.Results?.[0];
          if (winner) {
            winnersByRound.set(Number(race.round), winner);
          }
        }

        const transformedDrivers = transformDriverStandings(
          driverRes.standings,
          polesByDriver,
          []
        );
        const transformedConstructors = transformConstructorStandings(
          constructorRes.standings,
          transformedDrivers
        );
        const transformedRaces = transformScheduleToRaces(
          scheduleRes.races,
          winnersByRound
        );
        const transformedCircuits = transformCircuits(circuitsRes, []);

        setResolvedSeasonYear(resolvedYear);
        if (seasonsList.length > 0) {
          setAvailableSeasons(seasonsList);
        }
        setDrivers(transformedDrivers);
        setConstructorStandings(transformedConstructors);
        setRaces(transformedRaces);
        setCircuits(transformedCircuits);
        setProgression([]);
      } catch (err) {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load Formula 1 data from Jolpica API.'
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadCore();

    return () => {
      active = false;
      controller.abort();
    };
  }, [requestedSeason, reloadTick]);

  const ensureSeasonResults = useCallback(async () => {
    if (
      resultsLoaded ||
      resultsLoading ||
      seasonResultsCacheRef.current?.year === seasonYear
    ) {
      return;
    }

    setResultsLoading(true);
    try {
      const [raceResults, sprintResults] = await Promise.all([
        getSeasonResults(seasonYear),
        getSeasonSprintResults(seasonYear).catch(() => []),
      ]);

      seasonResultsCacheRef.current = {
        year: seasonYear,
        raceResults,
        sprintResults,
      };

      const updatedDrivers = transformDriverStandings(
        rawDriverStandingsRef.current,
        polesByDriverRef.current,
        raceResults
      );
      const updatedConstructors = transformConstructorStandings(
        rawConstructorStandingsRef.current,
        updatedDrivers
      );
      const updatedCircuits = transformCircuits(rawCircuitsRef.current, raceResults);
      const updatedProgression = buildProgressionSeries(
        updatedDrivers,
        raceResults,
        sprintResults
      );

      const fullByRound = new Map<number, JolpicaRace>();
      for (const r of raceResults) {
        fullByRound.set(Number(r.round), r);
      }

      setDrivers(updatedDrivers);
      setConstructorStandings(updatedConstructors);
      setCircuits(updatedCircuits);
      setProgression(updatedProgression);
      setRaces((prev) =>
        prev.map((race) => {
          if (!race.round) return race;
          const full = fullByRound.get(race.round);
          if (!full?.Results || full.Results.length === 0) return race;
          return {
            ...race,
            results: full.Results.map(transformRaceResult),
            fastestLap: extractFastestLap(full.Results) ?? race.fastestLap,
          };
        })
      );
      setResultsLoaded(true);
    } catch {
      // Keep existing overview data intact if full-season pagination fails
    } finally {
      setResultsLoading(false);
    }
  }, [resultsLoaded, resultsLoading, seasonYear]);

  const loadRaceDetails = useCallback(
    async (raceId: string): Promise<Race | null> => {
      const target = races.find((r) => r.id === raceId);
      if (!target || !target.round) {
        return target ?? null;
      }

      if (target.status !== 'completed') {
        return target;
      }

      const [raceRes, qualiRes] = await Promise.all([
        getRoundRaceResults(seasonYear, target.round),
        getRoundQualifyingResults(seasonYear, target.round).catch(() => null),
        target.sprint
          ? getRoundSprintResults(seasonYear, target.round).catch(() => null)
          : Promise.resolve(null),
      ]);

      // Try fetching OpenF1 tyre stints for this race weekend
      let strategies = target.strategies;
      if (!strategies) {
        try {
          const sessions = await getOpenF1Sessions({
            year: seasonYear,
            session_name: 'Race',
            country_name: mapJolpicaCountryToOpenF1(target.country),
          });
          const raceDateMs = new Date(target.raceDate).getTime();
          const matchedSession = sessions.find((s) => {
            const diff = Math.abs(new Date(s.date_start).getTime() - raceDateMs);
            return diff < 3 * 24 * 60 * 60 * 1000;
          }) ?? sessions[0];

          if (matchedSession) {
            const [stints, of1Drivers] = await Promise.all([
              getOpenF1Stints(matchedSession.session_key),
              getOpenF1Drivers(matchedSession.session_key),
            ]);
            const parsed = transformOpenF1StintsToStrategies(
              stints,
              of1Drivers,
              drivers
            );
            if (parsed.length > 0) {
              strategies = parsed;
            }
          }
        } catch {
          // OpenF1 stint data is optional (not available for all historical races)
        }
      }

      const updated: Race = {
        ...target,
        results:
          raceRes?.Results && raceRes.Results.length > 0
            ? dedupeByDriverId(raceRes.Results.map(transformRaceResult))
            : target.results,
        fastestLap:
          raceRes?.Results && raceRes.Results.length > 0
            ? extractFastestLap(raceRes.Results) ?? target.fastestLap
            : target.fastestLap,
        qualifying:
          qualiRes?.QualifyingResults && qualiRes.QualifyingResults.length > 0
            ? dedupeByDriverId(
                qualiRes.QualifyingResults.map(transformQualifyingResult)
              )
            : target.qualifying,
        strategies,
      };

      setRaces((prev) => prev.map((r) => (r.id === raceId ? updated : r)));
      return updated;
    },
    [drivers, races, seasonYear]
  );

  const standings = useMemo(
    () => [...drivers].sort((a, b) => b.points - a.points),
    [drivers]
  );

  const teams: Team[] = useMemo(
    () =>
      constructorStandings.map(({ id, name, code, country, engine }) => ({
        id,
        name,
        code,
        country,
        engine,
      })),
    [constructorStandings]
  );

  const season = useMemo(
    () => buildSeasonMeta(seasonYear, races),
    [seasonYear, races]
  );

  const value: F1DataContextValue = {
    loading,
    error,
    seasonYear,
    availableSeasons,
    setSeasonYear,
    refresh,
    season,
    drivers,
    standings,
    teams,
    constructorStandings,
    races,
    circuits,
    progression,
    resultsLoading,
    resultsLoaded,
    ensureSeasonResults,
    loadRaceDetails,
  };

  return <F1DataContext.Provider value={value}>{children}</F1DataContext.Provider>;
}
