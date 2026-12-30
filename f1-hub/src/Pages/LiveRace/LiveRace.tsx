import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import LiveLeaderboard from '../../Components/LiveLeaderboard/LiveLeaderboard';
import StatCard from '../../Components/StatCard/StatCard';
import PageLoader from '../../Components/PageLoader/PageLoader';
import EmptyState from '../../Components/EmptyState/EmptyState';
import {
  getOpenF1CarData,
  getOpenF1Drivers,
  getOpenF1Intervals,
  getOpenF1Laps,
  getOpenF1Pits,
  getOpenF1Positions,
  getOpenF1RaceControl,
  getOpenF1Sessions,
  getOpenF1Stints,
  getOpenF1Weather,
  isSessionActive,
} from '../../services/api/openf1';
import type {
  OpenF1CarData,
  OpenF1Driver,
  OpenF1Interval,
  OpenF1Lap,
  OpenF1Pit,
  OpenF1Position,
  OpenF1RaceControl,
  OpenF1Session,
  OpenF1Stint,
  OpenF1Weather,
} from '../../types/api.types';
import type { ClassifiedCar, Driver, TyreCompoundId } from '../../types/f1';
import { formatLapTime } from '../../utils/lapTimes';
import { getLastName } from '../../utils/names';
import '../../styles/live.css';
import '../../styles/cards.css';

const LIVE_POLL_MS = 10000;

function normalizeTyre(compound: string | null): TyreCompoundId {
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

function parseGapSeconds(val: number | string | null | undefined): number | null {
  if (typeof val === 'number' && !Number.isNaN(val)) {
    return val;
  }
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^0-9.-]/g, '');
    const parsed = Number(cleaned);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

function dedupeOpenF1Drivers(of1Drivers: OpenF1Driver[]): OpenF1Driver[] {
  const seen = new Set<number>();
  const unique: OpenF1Driver[] = [];
  for (const d of of1Drivers) {
    if (!seen.has(d.driver_number)) {
      seen.add(d.driver_number);
      unique.push(d);
    }
  }
  return unique;
}

function mapOpenF1Drivers(of1Drivers: OpenF1Driver[]): Driver[] {
  return dedupeOpenF1Drivers(of1Drivers).map((d) => ({
    id: `of1-${d.driver_number}`,
    name: d.full_name || `${d.first_name} ${d.last_name}`,
    number: d.driver_number,
    nationality: d.country_code ?? '',
    flag: d.country_code ?? '',
    team: d.team_name,
    points: 0,
    wins: 0,
    podiums: 0,
    poles: 0,
    bestFinish: 0,
  }));
}

function LiveRace() {
  const [favouriteId] = useLocalStorage<string | null>('f1hub:favouriteDriver', null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [session, setSession] = useState<OpenF1Session | null>(null);
  const [isLive, setIsLive] = useState(false);

  const [of1Drivers, setOf1Drivers] = useState<OpenF1Driver[]>([]);
  const [positions, setPositions] = useState<OpenF1Position[]>([]);
  const [intervals, setIntervals] = useState<OpenF1Interval[]>([]);
  const [laps, setLaps] = useState<OpenF1Lap[]>([]);
  const [pits, setPits] = useState<OpenF1Pit[]>([]);
  const [stints, setStints] = useState<OpenF1Stint[]>([]);
  const [raceControl, setRaceControl] = useState<OpenF1RaceControl[]>([]);
  const [weather, setWeather] = useState<OpenF1Weather | null>(null);

  const [selectedDriverNum, setSelectedDriverNum] = useState<number | null>(null);
  const [telemetry, setTelemetry] = useState<OpenF1CarData | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState(false);

  const loadSessionData = useCallback(async (signal?: AbortSignal) => {
    try {
      const latestSessions = await getOpenF1Sessions(
        { session_key: 'latest' },
        { signal, ttlMs: 10000 }
      );
      const latest = latestSessions[0] ?? null;

      if (!latest) {
        setSession(null);
        setIsLive(false);
        setError(null);
        return;
      }

      const active = isSessionActive(latest);
      setSession(latest);
      setIsLive(active);

      const ttlMs = active ? 4000 : 60000;
      const key = latest.session_key;

      const [
        driversRes,
        positionsRes,
        intervalsRes,
        lapsRes,
        pitsRes,
        stintsRes,
        rcRes,
        weatherRes,
      ] = await Promise.all([
        getOpenF1Drivers(key, { signal, ttlMs }),
        getOpenF1Positions(key, { signal, ttlMs }),
        getOpenF1Intervals(key, { signal, ttlMs }),
        getOpenF1Laps(key, undefined, { signal, ttlMs }),
        getOpenF1Pits(key, { signal, ttlMs }),
        getOpenF1Stints(key, { signal, ttlMs }),
        getOpenF1RaceControl(key, { signal, ttlMs }),
        getOpenF1Weather(key, { signal, ttlMs }),
      ]);

      setOf1Drivers(dedupeOpenF1Drivers(driversRes));
      setPositions(positionsRes);
      setIntervals(intervalsRes);
      setLaps(lapsRes);
      setPits(pitsRes);
      setStints(stintsRes);
      setRaceControl(rcRes);
      setWeather(weatherRes.length > 0 ? weatherRes[weatherRes.length - 1] : null);
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach OpenF1 timing service.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void loadSessionData(controller.signal);

    return () => {
      controller.abort();
    };
  }, [loadSessionData]);

  // Poll only when a live session is active
  useEffect(() => {
    if (!isLive) {
      return undefined;
    }
    const timer = setInterval(() => {
      void loadSessionData();
    }, LIVE_POLL_MS);

    return () => clearInterval(timer);
  }, [isLive, loadSessionData]);

  // Fetch car telemetry for selected driver
  useEffect(() => {
    if (!session || selectedDriverNum === null) {
      setTelemetry(null);
      return;
    }

    const controller = new AbortController();
    setTelemetryLoading(true);

    getOpenF1CarData(session.session_key, selectedDriverNum, {
      signal: controller.signal,
      ttlMs: isLive ? 4000 : 60000,
    })
      .then((samples) => {
        setTelemetry(samples.length > 0 ? samples[samples.length - 1] : null);
      })
      .catch(() => {
        setTelemetry(null);
      })
      .finally(() => {
        setTelemetryLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [session, selectedDriverNum, isLive]);

  const mappedDrivers = useMemo(() => mapOpenF1Drivers(of1Drivers), [of1Drivers]);

  useEffect(() => {
    if (selectedDriverNum === null && of1Drivers.length > 0) {
      setSelectedDriverNum(of1Drivers[0].driver_number);
    }
  }, [of1Drivers, selectedDriverNum]);

  const classification: ClassifiedCar[] = useMemo(() => {
    if (of1Drivers.length === 0) return [];

    const latestPos = new Map<number, number>();
    for (const p of positions) {
      latestPos.set(p.driver_number, p.position);
    }

    const latestInt = new Map<number, OpenF1Interval>();
    for (const item of intervals) {
      latestInt.set(item.driver_number, item);
    }

    const latestLap = new Map<number, OpenF1Lap>();
    for (const l of laps) {
      const prev = latestLap.get(l.driver_number);
      if (!prev || l.lap_number >= prev.lap_number) {
        latestLap.set(l.driver_number, l);
      }
    }

    const latestStint = new Map<number, OpenF1Stint>();
    for (const s of stints) {
      const prev = latestStint.get(s.driver_number);
      if (!prev || s.stint_number >= prev.stint_number) {
        latestStint.set(s.driver_number, s);
      }
    }

    const pitCounts = new Map<number, number>();
    for (const pit of pits) {
      pitCounts.set(pit.driver_number, (pitCounts.get(pit.driver_number) ?? 0) + 1);
    }

    const rows: ClassifiedCar[] = of1Drivers.map((d, index) => {
      const pos = latestPos.get(d.driver_number) ?? index + 1;
      const intervalRow = latestInt.get(d.driver_number);
      const lapRow = latestLap.get(d.driver_number);
      const stintRow = latestStint.get(d.driver_number);
      const stintAge =
        stintRow && lapRow
          ? Math.max(0, lapRow.lap_number - stintRow.lap_start + stintRow.tyre_age_at_start)
          : stintRow?.tyre_age_at_start ?? 0;

      return {
        driverId: `of1-${d.driver_number}`,
        grid: pos,
        pace: 0,
        stints: [],
        stintIndex: 0,
        tyre: normalizeTyre(stintRow?.compound ?? null),
        tyreAge: stintAge,
        stops: pitCounts.get(d.driver_number) ?? 0,
        justPitted: false,
        totalTime: 0,
        lastLap: lapRow?.lap_duration ?? null,
        retiresAfterLap: null,
        retired: false,
        retiredLap: null,
        position: pos,
        gapToLeader: parseGapSeconds(intervalRow?.gap_to_leader),
        interval: parseGapSeconds(intervalRow?.interval),
      };
    });

    return rows.sort((a, b) => a.position - b.position);
  }, [of1Drivers, positions, intervals, laps, stints, pits]);

  const fastestLapInfo = useMemo(() => {
    let best: OpenF1Lap | null = null;
    for (const l of laps) {
      if (l.lap_duration !== null && l.lap_duration > 0) {
        if (!best || (best.lap_duration !== null && l.lap_duration < best.lap_duration)) {
          best = l;
        }
      }
    }
    if (!best || best.lap_duration === null) return null;
    const drv = of1Drivers.find((d) => d.driver_number === best.driver_number);
    return {
      time: best.lap_duration,
      lap: best.lap_number,
      driverName: drv ? getLastName(drv.full_name || drv.last_name) : `#${best.driver_number}`,
    };
  }, [laps, of1Drivers]);

  if (loading && !session) {
    return <PageLoader />;
  }

  if (error && !session) {
    return (
      <EmptyState
        icon="⚠️"
        title="Unable to load OpenF1 session"
        message={error}
        actionLabel="Retry"
        onAction={() => {
          setLoading(true);
          void loadSessionData();
        }}
      />
    );
  }

  if (!session) {
    return (
      <EmptyState
        title="No active or recent session"
        message="OpenF1 has no session timing data available right now."
        actionLabel="Refresh"
        onAction={() => {
          setLoading(true);
          void loadSessionData();
        }}
      />
    );
  }

  const recentMessages = [...raceControl].reverse().slice(0, 12);
  const currentLap = laps.reduce((max, l) => Math.max(max, l.lap_number), 0);

  return (
    <div className="live-page">
      <header className="page-header">
        <h1 className="page-title">
          {isLive ? 'Live Session' : 'Latest Session'}
        </h1>
        <p className="page-subtitle">
          {session.country_name} · {session.circuit_short_name} · {session.session_name}{' '}
          ({session.year}) ·{' '}
          {isLive ? 'LIVE timing active' : 'No live session currently active — showing latest completed OpenF1 session'}
        </p>
      </header>

      <div className="live-layout">
        <div className="live-main">
          {classification.length > 0 ? (
            <LiveLeaderboard
              rows={classification}
              drivers={mappedDrivers}
              favouriteId={favouriteId}
            />
          ) : (
            <EmptyState
              title="Timing data unavailable"
              message="Driver positions for this session are not available from OpenF1."
            />
          )}
        </div>

        <aside className="live-side">
          <StatCard
            label="Session Status"
            value={isLive ? 'LIVE' : 'COMPLETED'}
            detail={currentLap > 0 ? `Lap ${currentLap}` : session.session_type}
          />
          <StatCard
            label="Fastest Lap"
            value={fastestLapInfo ? formatLapTime(fastestLapInfo.time) : '—'}
            detail={
              fastestLapInfo
                ? `${fastestLapInfo.driverName} · Lap ${fastestLapInfo.lap}`
                : 'No lap time recorded'
            }
          />
          <StatCard
            label="Pit Stops"
            value={pits.length}
            detail="recorded in session"
          />
          {weather && (
            <StatCard
              label="Track Weather"
              value={`${Math.round(weather.track_temperature)}°C`}
              detail={`Air ${Math.round(weather.air_temperature)}°C · Humidity ${Math.round(weather.humidity)}%${weather.rainfall > 0 ? ' · Rain' : ''}`}
            />
          )}

          <div>
            <h2 className="section-title">Car Telemetry</h2>
            {of1Drivers.length > 0 && (
              <select
                className="garage-select-input"
                aria-label="Select driver for telemetry"
                value={selectedDriverNum ?? ''}
                onChange={(e) => setSelectedDriverNum(Number(e.target.value))}
                style={{ width: '100%', marginBottom: '12px' }}
              >
                {of1Drivers.map((d) => (
                  <option key={d.driver_number} value={d.driver_number}>
                    #{d.driver_number} {d.full_name || d.last_name} ({d.team_name})
                  </option>
                ))}
              </select>
            )}

            {telemetryLoading ? (
              <p className="card-note">Loading telemetry…</p>
            ) : telemetry ? (
              <StatCard
                label="Latest Sample"
                value={`${telemetry.speed} km/h`}
                detail={`Gear ${telemetry.n_gear} · ${telemetry.rpm} RPM · Throttle ${telemetry.throttle}% · Brake ${telemetry.brake}%`}
              />
            ) : (
              <p className="card-note">
                Car telemetry is not available for this driver/session.
              </p>
            )}
          </div>

          <div>
            <h2 className="section-title">Race control</h2>
            {recentMessages.length === 0 ? (
              <p className="card-note">No race control messages.</p>
            ) : (
              <ul className="event-feed">
                {recentMessages.map((msg, idx) => (
                  <li key={`${msg.date}-${idx}`} className="event-item">
                    <span className="event-lap">
                      {msg.lap_number ? `L${msg.lap_number}` : msg.category}
                    </span>
                    <span className="event-text">{msg.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      <p className="card-note">
        Timing, tyre stints, weather, race control and telemetry powered by OpenF1 API.
      </p>
    </div>
  );
}

export default LiveRace;
