import type { Request, Response } from 'express';
import {
  getF1ResourceInfo,
  getJolpicaCalendar,
  getJolpicaCircuits,
  getJolpicaConstructorStandings,
  getJolpicaDriverStandings,
  getJolpicaQualifyingResults,
  getJolpicaRaceResults,
  getJolpicaSeasonPoles,
  getJolpicaSeasonResults,
  getJolpicaSeasons,
  getJolpicaSeasonSprintResults,
  getJolpicaSeasonWinners,
  getJolpicaSprintResults,
  getOpenF1SessionCarDataProxy,
  getOpenF1SessionDriversProxy,
  getOpenF1SessionIntervalsProxy,
  getOpenF1SessionLapsProxy,
  getOpenF1SessionPitProxy,
  getOpenF1SessionPositionProxy,
  getOpenF1SessionRaceControlProxy,
  getOpenF1SessionsProxy,
  getOpenF1SessionStintsProxy,
  getOpenF1SessionWeatherProxy,
} from '../services/f1Service.js';

function getQueryString(req: Request, key: string): string | undefined {
  const val = req.query[key];
  return typeof val === 'string' ? val : undefined;
}

function getParamString(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : val;
}

export function handleGetF1Info(req: Request, res: Response): void {
  const resource = getQueryString(req, 'resource');
  const data = getF1ResourceInfo(resource);

  res.status(200).json({
    success: true,
    data,
  });
}

export async function handleGetSeasons(_req: Request, res: Response): Promise<void> {
  const result = await getJolpicaSeasons();
  res.status(200).json({ success: true, ...result });
}

export async function handleGetCalendar(req: Request, res: Response): Promise<void> {
  const result = await getJolpicaCalendar(getQueryString(req, 'season'));
  res.status(200).json({ success: true, ...result });
}

export async function handleGetDriverStandings(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getJolpicaDriverStandings(getQueryString(req, 'season'));
  res.status(200).json({ success: true, ...result });
}

export async function handleGetConstructorStandings(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getJolpicaConstructorStandings(
    getQueryString(req, 'season')
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetCircuits(req: Request, res: Response): Promise<void> {
  const result = await getJolpicaCircuits(getQueryString(req, 'season'));
  res.status(200).json({ success: true, ...result });
}

export async function handleGetRaceResults(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getJolpicaRaceResults(
    getParamString(req, 'round'),
    getQueryString(req, 'season')
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetQualifyingResults(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getJolpicaQualifyingResults(
    getParamString(req, 'round'),
    getQueryString(req, 'season')
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetSprintResults(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getJolpicaSprintResults(
    getParamString(req, 'round'),
    getQueryString(req, 'season')
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetOpenF1Sessions(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getOpenF1SessionsProxy({
    session_key: getQueryString(req, 'session_key'),
    meeting_key: getQueryString(req, 'meeting_key'),
    year: getQueryString(req, 'year'),
    session_name: getQueryString(req, 'session_name'),
    session_type: getQueryString(req, 'session_type'),
    country_name: getQueryString(req, 'country_name'),
    date_start: getQueryString(req, 'date_start'),
    date_end: getQueryString(req, 'date_end'),
  });
  res.status(200).json({ success: true, ...result });
}

export async function handleGetOpenF1Drivers(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getOpenF1SessionDriversProxy(
    getParamString(req, 'sessionKey')
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetOpenF1Stints(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getOpenF1SessionStintsProxy(
    getParamString(req, 'sessionKey')
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetOpenF1Laps(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getOpenF1SessionLapsProxy(
    getParamString(req, 'sessionKey'),
    {
      session_key: getQueryString(req, 'session_key'),
      meeting_key: getQueryString(req, 'meeting_key'),
      driver_number: getQueryString(req, 'driver_number'),
      lap_number: getQueryString(req, 'lap_number'),
      date_start: getQueryString(req, 'date_start'),
      date_end: getQueryString(req, 'date_end'),
    }
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetOpenF1Weather(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getOpenF1SessionWeatherProxy(
    getParamString(req, 'sessionKey')
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetOpenF1RaceControl(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getOpenF1SessionRaceControlProxy(
    getParamString(req, 'sessionKey')
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetSeasonWinners(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getJolpicaSeasonWinners(getQueryString(req, 'season'));
  res.status(200).json({ success: true, ...result });
}

export async function handleGetSeasonPoles(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getJolpicaSeasonPoles(getQueryString(req, 'season'));
  res.status(200).json({ success: true, ...result });
}

export async function handleGetSeasonResults(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getJolpicaSeasonResults(
    getQueryString(req, 'season'),
    getQueryString(req, 'limit') ?? '100',
    getQueryString(req, 'offset') ?? '0'
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetSeasonSprintResults(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getJolpicaSeasonSprintResults(
    getQueryString(req, 'season'),
    getQueryString(req, 'limit') ?? '100',
    getQueryString(req, 'offset') ?? '0'
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetOpenF1Position(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getOpenF1SessionPositionProxy(
    getParamString(req, 'sessionKey')
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetOpenF1Intervals(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getOpenF1SessionIntervalsProxy(
    getParamString(req, 'sessionKey')
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetOpenF1Pit(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getOpenF1SessionPitProxy(
    getParamString(req, 'sessionKey')
  );
  res.status(200).json({ success: true, ...result });
}

export async function handleGetOpenF1CarData(
  req: Request,
  res: Response
): Promise<void> {
  const result = await getOpenF1SessionCarDataProxy(
    getParamString(req, 'sessionKey'),
    getQueryString(req, 'driver_number') ?? ''
  );
  res.status(200).json({ success: true, ...result });
}
