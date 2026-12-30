import { useEffect, useState } from 'react';
import ConstructorTable from '../../Components/ConstructorTable/ConstructorTable';
import FilterChips from '../../Components/FilterChips/FilterChips';
import StandingsTable from '../../Components/StandingsTable/StandingsTable';
import TitleBattle from '../../Components/TitleBattle/TitleBattle';
import PageLoader from '../../Components/PageLoader/PageLoader';
import EmptyState from '../../Components/EmptyState/EmptyState';
import { useF1Data } from '../../hooks/useF1Data';
import '../../styles/battle.css';

const tabOptions = [
  { id: 'drivers', label: 'Drivers' },
  { id: 'constructors', label: 'Constructors' },
  { id: 'battle', label: 'Title battle' },
];

function Standings() {
  const {
    loading,
    error,
    refresh,
    standings,
    constructorStandings,
    races,
    season,
    ensureSeasonResults,
  } = useF1Data();
  const [activeTab, setActiveTab] = useState('drivers');

  useEffect(() => {
    if (!loading && races.length > 0) {
      void ensureSeasonResults();
    }
  }, [loading, races.length, ensureSeasonResults]);

  if (loading && standings.length === 0) {
    return <PageLoader />;
  }

  if (error && standings.length === 0) {
    return (
      <EmptyState
        icon="⚠️"
        title="Unable to load standings"
        message={error}
        actionLabel="Retry"
        onAction={refresh}
      />
    );
  }

  const completedRaces = races.filter((race) => race.status === 'completed');
  const lastRound =
    completedRaces.length > 0
      ? completedRaces[completedRaces.length - 1].round ?? completedRaces.length
      : 0;

  return (
    <div className="standings-page">
      <header className="page-header">
        <h1 className="page-title">Championship</h1>
        <p className="page-subtitle">
          After round {lastRound} of {season.totalRounds} · {season.year} season
        </p>
      </header>

      <FilterChips
        options={tabOptions}
        selected={activeTab}
        onSelect={setActiveTab}
      />

      {activeTab === 'drivers' && (
        <StandingsTable drivers={standings} standings={standings} />
      )}
      {activeTab === 'constructors' && (
        <ConstructorTable teams={constructorStandings} />
      )}
      {activeTab === 'battle' && <TitleBattle />}
    </div>
  );
}

export default Standings;
