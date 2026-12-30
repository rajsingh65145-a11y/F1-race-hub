import { useEffect, useMemo, useState } from 'react';
import DriverCard from '../../Components/DriverCard/DriverCard';
import SearchBar from '../../Components/SearchBar/SearchBar';
import StandingsTable from '../../Components/StandingsTable/StandingsTable';
import EmptyState from '../../Components/EmptyState/EmptyState';
import PageLoader from '../../Components/PageLoader/PageLoader';
import { useF1Data } from '../../hooks/useF1Data';
import '../../styles/drivers.css';
import '../../styles/cards.css';

const views = [
  { id: 'cards', label: 'Cards' },
  { id: 'standings', label: 'Standings' },
];

function Drivers() {
  const { loading, error, refresh, drivers, standings, seasonYear, ensureSeasonResults } =
    useF1Data();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTeam, setSelectedTeam] = useState('All');
  const [view, setView] = useState('cards');

  useEffect(() => {
    if (!loading && drivers.length > 0) {
      void ensureSeasonResults();
    }
  }, [loading, drivers.length, ensureSeasonResults]);

  const teams = useMemo(
    () => ['All', ...new Set(drivers.map((driver) => driver.team))],
    [drivers]
  );

  if (loading && drivers.length === 0) {
    return <PageLoader />;
  }

  if (error && drivers.length === 0) {
    return (
      <EmptyState
        icon="⚠️"
        title="Unable to load drivers"
        message={error}
        actionLabel="Retry"
        onAction={refresh}
      />
    );
  }

  const filteredDrivers = standings.filter((driver) => {
    const matchesSearch = driver.name
      .toLowerCase()
      .includes(searchTerm.toLowerCase());
    const matchesTeam = selectedTeam === 'All' || driver.team === selectedTeam;

    return matchesSearch && matchesTeam;
  });

  let content;

  if (filteredDrivers.length === 0) {
    content = (
      <EmptyState
        title="No drivers found"
        message="Try a different name, or choose another team."
        actionLabel="Clear filters"
        onAction={() => {
          setSearchTerm('');
          setSelectedTeam('All');
        }}
      />
    );
  } else if (view === 'cards') {
    content = (
      <div className="drivers-grid">
        {filteredDrivers.map((driver) => (
          <DriverCard
            key={driver.id}
            driver={driver}
            position={standings.indexOf(driver) + 1}
          />
        ))}
      </div>
    );
  } else {
    content = <StandingsTable drivers={filteredDrivers} standings={standings} />;
  }

  return (
    <div className="drivers-page">
      <header className="page-header">
        <h1 className="page-title">Drivers</h1>
        <p className="page-subtitle">
          {filteredDrivers.length} drivers · {seasonYear} season
        </p>
      </header>

      <div className="drivers-toolbar">
        <SearchBar
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder="Search drivers..."
        />

        <div className="view-toggle">
          {views.map((item) => (
            <button
              key={item.id}
              className={`toggle-btn ${view === item.id ? 'toggle-btn-active' : ''}`}
              onClick={() => setView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="filter-chips">
        {teams.map((team) => (
          <button
            key={team}
            className={`chip ${selectedTeam === team ? 'chip-active' : ''}`}
            onClick={() => setSelectedTeam(team)}
          >
            {team}
          </button>
        ))}
      </div>

      {content}
    </div>
  );
}

export default Drivers;
