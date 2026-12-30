import { useEffect } from 'react';
import ConstructorTable from '../../Components/ConstructorTable/ConstructorTable';
import TeamCard from '../../Components/TeamCard/TeamCard';
import PageLoader from '../../Components/PageLoader/PageLoader';
import EmptyState from '../../Components/EmptyState/EmptyState';
import { useF1Data } from '../../hooks/useF1Data';
import '../../styles/teams.css';
import '../../styles/cards.css';

function Teams() {
  const { loading, error, refresh, constructorStandings, seasonYear, ensureSeasonResults } =
    useF1Data();

  useEffect(() => {
    if (!loading && constructorStandings.length > 0) {
      void ensureSeasonResults();
    }
  }, [loading, constructorStandings.length, ensureSeasonResults]);

  if (loading && constructorStandings.length === 0) {
    return <PageLoader />;
  }

  if (error && constructorStandings.length === 0) {
    return (
      <EmptyState
        icon="⚠️"
        title="Unable to load teams"
        message={error}
        actionLabel="Retry"
        onAction={refresh}
      />
    );
  }

  return (
    <div className="teams-page">
      <header className="page-header">
        <h1 className="page-title">Teams</h1>
        <p className="page-subtitle">
          {constructorStandings.length} constructors · {seasonYear} season
        </p>
      </header>

      <section>
        <h2 className="section-title">Constructor standings</h2>
        <ConstructorTable teams={constructorStandings} />
      </section>

      <section className="teams-section">
        <h2 className="section-title">Team profiles</h2>
        <div className="teams-grid">
          {constructorStandings.map((team, index) => (
            <TeamCard key={team.id} team={team} position={index + 1} />
          ))}
        </div>
      </section>
    </div>
  );
}

export default Teams;
