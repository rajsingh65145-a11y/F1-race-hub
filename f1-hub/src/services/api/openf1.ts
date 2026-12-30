import { ApiError, fetchBackendData, type FetchJsonOptions } from './apiConfig';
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

function buildQuery(
  params: Record<string, string | number | undefined>
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

async function fetchOpenF1List<T>(
  path: string,
  options?: FetchJsonOptions
): Promise<T[]> {
  try {
    const data = await fetchBackendData<T[]>(path, options);
    return Array.isArray(data) ? data : [];
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return [];
    }
    throw err;
  }
}

export async function getOpenF1Sessions(
  params: {
    year?: number;
    session_key?: number | 'latest';
    session_name?: string;
    session_type?: string;
    country_name?: string;
  },
  options?: FetchJsonOptions
): Promise<OpenF1Session[]> {
  const qs = buildQuery(params);
  return fetchOpenF1List<OpenF1Session>(`/f1/openf1/sessions${qs}`, options);
}

export async function getOpenF1Drivers(
  sessionKey: number | 'latest',
  options?: FetchJsonOptions
): Promise<OpenF1Driver[]> {
  return fetchOpenF1List<OpenF1Driver>(
    `/f1/openf1/sessions/${sessionKey}/drivers`,
    options
  );
}

export async function getOpenF1Positions(
  sessionKey: number | 'latest',
  options?: FetchJsonOptions
): Promise<OpenF1Position[]> {
  return fetchOpenF1List<OpenF1Position>(
    `/f1/openf1/sessions/${sessionKey}/position`,
    options
  );
}

export async function getOpenF1Intervals(
  sessionKey: number | 'latest',
  options?: FetchJsonOptions
): Promise<OpenF1Interval[]> {
  return fetchOpenF1List<OpenF1Interval>(
    `/f1/openf1/sessions/${sessionKey}/intervals`,
    options
  );
}

export async function getOpenF1Laps(
  sessionKey: number | 'latest',
  driverNumber?: number,
  options?: FetchJsonOptions
): Promise<OpenF1Lap[]> {
  const qs = buildQuery({ driver_number: driverNumber });
  return fetchOpenF1List<OpenF1Lap>(
    `/f1/openf1/sessions/${sessionKey}/laps${qs}`,
    options
  );
}

export async function getOpenF1Pits(
  sessionKey: number | 'latest',
  options?: FetchJsonOptions
): Promise<OpenF1Pit[]> {
  return fetchOpenF1List<OpenF1Pit>(
    `/f1/openf1/sessions/${sessionKey}/pit`,
    options
  );
}

export async function getOpenF1Stints(
  sessionKey: number | 'latest',
  options?: FetchJsonOptions
): Promise<OpenF1Stint[]> {
  return fetchOpenF1List<OpenF1Stint>(
    `/f1/openf1/sessions/${sessionKey}/stints`,
    options
  );
}

export async function getOpenF1RaceControl(
  sessionKey: number | 'latest',
  options?: FetchJsonOptions
): Promise<OpenF1RaceControl[]> {
  return fetchOpenF1List<OpenF1RaceControl>(
    `/f1/openf1/sessions/${sessionKey}/race-control`,
    options
  );
}

export async function getOpenF1Weather(
  sessionKey: number | 'latest',
  options?: FetchJsonOptions
): Promise<OpenF1Weather[]> {
  return fetchOpenF1List<OpenF1Weather>(
    `/f1/openf1/sessions/${sessionKey}/weather`,
    options
  );
}

export async function getOpenF1CarData(
  sessionKey: number | 'latest',
  driverNumber: number,
  options?: FetchJsonOptions
): Promise<OpenF1CarData[]> {
  const qs = buildQuery({ driver_number: driverNumber });
  return fetchOpenF1List<OpenF1CarData>(
    `/f1/openf1/sessions/${sessionKey}/car-data${qs}`,
    options
  );
}

/**
 * Determines whether an OpenF1 session is currently live based on UTC timestamps.
 */
export function isSessionActive(session: OpenF1Session | null, nowMs = Date.now()): boolean {
  if (!session) {
    return false;
  }
  const start = new Date(session.date_start).getTime();
  const end = new Date(session.date_end).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) {
    return false;
  }
  const bufferStart = start - 5 * 60 * 1000;
  const bufferEnd = end + 10 * 60 * 1000;
  return nowMs >= bufferStart && nowMs <= bufferEnd;
}
