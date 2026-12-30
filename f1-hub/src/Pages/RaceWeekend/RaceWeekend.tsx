import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import TyreGuide from '../../Components/TyreGuide/TyreGuide';
import TyreStrategy from '../../Components/TyreStrategy/TyreStrategy';
import Countdown from '../../Components/Countdown/Countdown';
import FilterChips from '../../Components/FilterChips/FilterChips';
import QualifyingResults from '../../Components/QualifyingResults/QualifyingResults';
import RaceResults from '../../Components/RaceResults/RaceResults';
import RecentResult from '../../Components/RecentResult/RecentResult';
import PageLoader from '../../Components/PageLoader/PageLoader';
import EmptyState from '../../Components/EmptyState/EmptyState';
import { useF1Data } from '../../hooks/useF1Data';
import { formatSession } from '../../utils/dates';
import type { Race } from '../../types/f1';
import '../../styles/profile.css';
import '../../styles/weekend.css';
import '../../styles/cards.css';

const MS_PER_HOUR = 1000 * 60 * 60;

// How many hours before qualifying each session starts (estimated fallback)
const standardSessions = [
  { name: 'Practice 1', hoursBeforeQuali: 27.5 },
  { name: 'Practice 2', hoursBeforeQuali: 24 },
  { name: 'Practice 3', hoursBeforeQuali: 3.5 },
  { name: 'Qualifying', hoursBeforeQuali: 0 },
];

const sprintSessions = [
  { name: 'Practice 1', hoursBeforeQuali: 27.5 },
  { name: 'Sprint Qualifying', hoursBeforeQuali: 23.5 },
  { name: 'Sprint', hoursBeforeQuali: 4 },
  { name: 'Qualifying', hoursBeforeQuali: 0 },
];

type TimelineStatus = 'done' | 'next' | 'upcoming';

const statusLabels: Record<TimelineStatus, string> = {
  done: 'Completed',
  next: 'Up next',
  upcoming: 'Upcoming',
};

const tabOptions = [
  { id: 'race', label: 'Race' },
  { id: 'qualifying', label: 'Qualifying' },
  { id: 'tyres', label: 'Tyres' },
];

function getWeekendSessions(race: Race): Array<{ name: string; time: Date }> {
  const template = race.sprint ? sprintSessions : standardSessions;
  const qualiTime = new Date(race.qualifyingDate ?? race.raceDate).getTime();

  const sessions = template.map((session) => ({
    name: session.name,
    time: new Date(qualiTime - session.hoursBeforeQuali * MS_PER_HOUR),
  }));

  sessions.push({ name: 'Race', time: new Date(race.raceDate) });

  return sessions;
}

function getSessionStatus(index: number, nextIndex: number): TimelineStatus {
  if (nextIndex === -1 || index < nextIndex) {
    return 'done';
  }
  if (index === nextIndex) {
    return 'next';
  }
  return 'upcoming';
}

function RaceWeekend() {
  const { raceId } = useParams();
  const { loading, error, refresh, races, drivers, circuits, loadRaceDetails } =
    useF1Data();
  const [activeTab, setActiveTab] = useState('race');
  const [detailsLoading, setDetailsLoading] = useState(false);

  const race = races.find((r) => r.id === raceId);

  useEffect(() => {
    if (!race || race.status !== 'completed') {
      return;
    }
    const needsFullResults = !race.results || race.results.length <= 3;
    const needsQualifying = !race.qualifying;
    if (!needsFullResults && !needsQualifying) {
      return;
    }

    let cancelled = false;
    setDetailsLoading(true);
    loadRaceDetails(race.id)
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setDetailsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [race?.id, race?.status]);

  if (loading && races.length === 0) {
    return <PageLoader />;
  }

  if (error && races.length === 0) {
    return (
      <EmptyState
        icon="⚠️"
        title="Unable to load race weekend"
        message={error}
        actionLabel="Retry"
        onAction={refresh}
      />
    );
  }

  if (!race) {
    return (
      <div className="profile-page">
        <Link to="/calendar" className="back-link">
          ← Race calendar
        </Link>
        <p className="empty-message">Race not found.</p>
      </div>
    );
  }

  const isCancelled = race.status === 'cancelled';
  const circuit = circuits.find((c) => c.name === race.circuit);
  const sessions = isCancelled ? [] : getWeekendSessions(race);
  const now = new Date();
  const nextIndex = sessions.findIndex((session) => session.time > now);

  let resultsContent: ReactNode = null;

  if (race.status === 'completed') {
    if (detailsLoading && (!race.results || race.results.length <= 3)) {
      resultsContent = <p className="card-note">Loading full race classification…</p>;
    } else if (activeTab === 'tyres') {
      resultsContent = (
        <>
          <TyreGuide />
          {race.strategies && race.strategies.length > 0 ? (
            <TyreStrategy race={race} drivers={drivers} />
          ) : (
            <p className="card-note">
              Tyre strategy data is not available for this race from OpenF1.
            </p>
          )}
        </>
      );
    } else if (activeTab === 'qualifying') {
      resultsContent =
        race.qualifying && race.qualifying.length > 0 ? (
          <QualifyingResults qualifying={race.qualifying} drivers={drivers} />
        ) : (
          <p className="card-note">
            Detailed qualifying data is not available for this race.
          </p>
        );
    } else if (race.results && race.results.length > 3) {
      resultsContent = <RaceResults race={race} drivers={drivers} />;
    } else if (race.results && race.results.length > 0) {
      resultsContent = (
        <div className="weekend-result">
          <RecentResult race={race} drivers={drivers} eyebrow="Race Result" />
        </div>
      );
    } else {
      resultsContent = (
        <p className="card-note">
          Official race results have not been published yet.
        </p>
      );
    }
  }

  return (
    <div className="profile-page">
      <Link to="/calendar" className="back-link">
        ← Race calendar
      </Link>

      <section className="profile-hero">
        {race.round && <span className="profile-number">{race.round}</span>}

        <div className="profile-hero-content">
          <div className="race-tags">
            {race.sprint && <span className="race-tag">Sprint</span>}
            <span className={`race-tag race-tag-${race.status}`}>
              {race.status}
            </span>
          </div>

          <p className="profile-kicker">
            {race.round ? `Round ${race.round} · ` : ''}
            {race.date}
          </p>
          <h1 className="weekend-title">{race.name}</h1>
          <p className="card-muted">
            {circuit ? (
              <Link to={`/circuits/${circuit.id}`} className="inline-link">
                {race.circuit}
              </Link>
            ) : (
              race.circuit
            )}{' '}
            · {race.city}, {race.country}
          </p>
          {race.status === 'upcoming' && <Countdown targetDate={race.raceDate} />}
        </div>
      </section>

      {resultsContent && (
        <section className="profile-section">
          <h2 className="section-title">Results</h2>

          <FilterChips
            options={tabOptions}
            selected={activeTab}
            onSelect={setActiveTab}
          />

          {resultsContent}
        </section>
      )}

      <section className="profile-section">
        <h2 className="section-title">Weekend timeline</h2>

        {isCancelled ? (
          <p className="empty-message">
            This Grand Prix was cancelled, so there are no sessions.
          </p>
        ) : (
          <>
            <ol className="timeline">
              {sessions.map((session, index) => {
                const status = getSessionStatus(index, nextIndex);

                return (
                  <li
                    key={session.name}
                    className={`timeline-item timeline-item-${status}`}
                  >
                    <span className="timeline-dot"></span>
                    <div className="timeline-content">
                      <strong>{session.name}</strong>
                      <span>{formatSession(session.time)}</span>
                    </div>
                    <span className="timeline-status">{statusLabels[status]}</span>
                  </li>
                );
              })}
            </ol>
            <p className="card-note">
              Times shown in your local timezone
            </p>
          </>
        )}
      </section>
    </div>
  );
}

export default RaceWeekend;
