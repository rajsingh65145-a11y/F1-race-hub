import { Router } from 'express';
import {
  handleGetCalendar,
  handleGetCircuits,
  handleGetConstructorStandings,
  handleGetDriverStandings,
  handleGetF1Info,
  handleGetOpenF1CarData,
  handleGetOpenF1Drivers,
  handleGetOpenF1Intervals,
  handleGetOpenF1Laps,
  handleGetOpenF1Pit,
  handleGetOpenF1Position,
  handleGetOpenF1RaceControl,
  handleGetOpenF1Sessions,
  handleGetOpenF1Stints,
  handleGetOpenF1Weather,
  handleGetQualifyingResults,
  handleGetRaceResults,
  handleGetSeasonPoles,
  handleGetSeasonResults,
  handleGetSeasons,
  handleGetSeasonSprintResults,
  handleGetSeasonWinners,
  handleGetSprintResults,
} from '../controllers/f1Controller.js';
import {
  validateOpenF1LapsQuery,
  validateOpenF1SessionsQuery,
} from '../middleware/requestValidation.js';
import { methodNotAllowed } from '../utils/httpError.js';

const f1Router = Router();
const getOnly = methodNotAllowed(['GET']);

f1Router.route('/info').get(handleGetF1Info).all(getOnly);
f1Router.route('/seasons').get(handleGetSeasons).all(getOnly);
f1Router.route('/calendar').get(handleGetCalendar).all(getOnly);
f1Router.route('/standings/drivers').get(handleGetDriverStandings).all(getOnly);
f1Router
  .route('/standings/constructors')
  .get(handleGetConstructorStandings)
  .all(getOnly);
f1Router.route('/circuits').get(handleGetCircuits).all(getOnly);
f1Router.route('/winners').get(handleGetSeasonWinners).all(getOnly);
f1Router.route('/poles').get(handleGetSeasonPoles).all(getOnly);
f1Router.route('/results').get(handleGetSeasonResults).all(getOnly);
f1Router.route('/sprint').get(handleGetSeasonSprintResults).all(getOnly);
f1Router.route('/races/:round/results').get(handleGetRaceResults).all(getOnly);
f1Router
  .route('/races/:round/qualifying')
  .get(handleGetQualifyingResults)
  .all(getOnly);
f1Router.route('/races/:round/sprint').get(handleGetSprintResults).all(getOnly);

f1Router
  .route('/openf1/sessions')
  .get(validateOpenF1SessionsQuery, handleGetOpenF1Sessions)
  .all(getOnly);
f1Router
  .route('/openf1/sessions/:sessionKey/drivers')
  .get(handleGetOpenF1Drivers)
  .all(getOnly);
f1Router
  .route('/openf1/sessions/:sessionKey/stints')
  .get(handleGetOpenF1Stints)
  .all(getOnly);
f1Router
  .route('/openf1/sessions/:sessionKey/laps')
  .get(validateOpenF1LapsQuery, handleGetOpenF1Laps)
  .all(getOnly);
f1Router
  .route('/openf1/sessions/:sessionKey/weather')
  .get(handleGetOpenF1Weather)
  .all(getOnly);
f1Router
  .route('/openf1/sessions/:sessionKey/race-control')
  .get(handleGetOpenF1RaceControl)
  .all(getOnly);
f1Router
  .route('/openf1/sessions/:sessionKey/position')
  .get(handleGetOpenF1Position)
  .all(getOnly);
f1Router
  .route('/openf1/sessions/:sessionKey/intervals')
  .get(handleGetOpenF1Intervals)
  .all(getOnly);
f1Router
  .route('/openf1/sessions/:sessionKey/pit')
  .get(handleGetOpenF1Pit)
  .all(getOnly);
f1Router
  .route('/openf1/sessions/:sessionKey/car-data')
  .get(handleGetOpenF1CarData)
  .all(getOnly);

export default f1Router;
