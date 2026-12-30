import { useState } from 'react';
import FilterChips from '../../Components/FilterChips/FilterChips';
import RaceCard from '../../Components/RaceCard/RaceCard';
import PageLoader from '../../Components/PageLoader/PageLoader';
import EmptyState from '../../Components/EmptyState/EmptyState';
import { useF1Data } from '../../hooks/useF1Data';
import '../../styles/calendar.css';
import '../../styles/cards.css';

const statusOptions = [
  { id: 'all', label: 'All' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
];

function Calendar() {
  const { loading, error, refresh, races, drivers, seasonYear } = useF1Data();
  const [statusFilter, setStatusFilter] = useState('all');

  if (loading && races.length === 0) {
    return <PageLoader />;
  }

  if (error && races.length === 0) {
    return (
      <EmptyState
        icon="⚠️"
        title="Unable to load race calendar"
        message={error}
        actionLabel="Retry"
        onAction={refresh}
      />
    );
  }

  const completedCount = races.filter((race) => race.status === 'completed').length;
  const upcomingCount = races.filter((race) => race.status === 'upcoming').length;
  const nextRace = races.find((race) => race.status === 'upcoming');

  const filteredRaces = races.filter(
    (race) => statusFilter === 'all' || race.status === statusFilter
  );

  return (
    <div className="calendar-page">
      <header className="page-header">
        <h1 className="page-title">Race Calendar</h1>
        <p className="page-subtitle">
          {completedCount} completed · {upcomingCount} upcoming · {seasonYear} season
        </p>
      </header>

      <FilterChips
        options={statusOptions}
        selected={statusFilter}
        onSelect={setStatusFilter}
      />

      {filteredRaces.length === 0 ? (
        <EmptyState
          title="No races match this filter"
          message="Try selecting another status filter."
          actionLabel="Show all races"
          onAction={() => setStatusFilter('all')}
        />
      ) : (
        <div className="calendar-grid">
          {filteredRaces.map((race) => {
            const winnerId =
              race.results && race.results.length > 0
                ? race.results[0].driverId
                : null;
            const winner = drivers.find((driver) => driver.id === winnerId);

            return (
              <RaceCard
                key={race.id}
                race={race}
                winner={winner}
                isNext={Boolean(nextRace && race.id === nextRace.id)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export default Calendar;
