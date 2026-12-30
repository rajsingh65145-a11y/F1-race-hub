import HeroRace from '../../Components/HeroRace/HeroRace';
import StatCard from '../../Components/StatCard/StatCard';
import ChampionshipLeader from '../../Components/ChampionshipLeader/ChampionshipLeader';
import NextRaceCard from '../../Components/NextRaceCard/NextRaceCard';
import RecentResult from '../../Components/RecentResult/RecentResult';
import PageLoader from '../../Components/PageLoader/PageLoader';
import EmptyState from '../../Components/EmptyState/EmptyState';
import { useF1Data } from '../../hooks/useF1Data';
import '../../styles/dashboard.css';
import '../../styles/cards.css';

function Home() {
  const { loading, error, refresh, races, season, drivers, standings } = useF1Data();

  if (loading && races.length === 0) {
    return <PageLoader />;
  }

  if (error && races.length === 0) {
    return (
      <EmptyState
        icon="⚠️"
        title="Unable to load season data"
        message={error}
        actionLabel="Retry"
        onAction={refresh}
      />
    );
  }

  const nextRace = races.find((race) => race.status === 'upcoming');
  const completedRaces = races.filter((race) => race.status === 'completed');
  const recentRace = completedRaces[completedRaces.length - 1];

  if (standings.length === 0 || (!nextRace && !recentRace)) {
    return (
      <EmptyState
        title="Season data not available"
        message="No race or standings data has been published for this season yet."
        actionLabel="Retry"
        onAction={refresh}
      />
    );
  }

  const leader = standings[0];
  const chasers = standings.slice(1, 3);
  const gap = standings.length > 1 ? leader.points - standings[1].points : 0;

  const winnersCount = drivers.filter((driver) => driver.wins > 0).length;

  const poleLeader = drivers.reduce((best, driver) => {
    return driver.poles > best.poles ? driver : best;
  }, drivers[0]);

  const completedCount = recentRace?.round ?? completedRaces.length;

  const stats = [
    {
      label: 'Rounds Completed',
      value: `${completedCount} / ${season.totalRounds}`,
      progress: season.totalRounds > 0 ? (completedCount / season.totalRounds) * 100 : 0,
    },
    { label: 'Race Winners', value: winnersCount, detail: 'different drivers this season' },
    {
      label: 'Most Poles',
      value: poleLeader ? poleLeader.poles : 0,
      detail: poleLeader ? poleLeader.name : '—',
    },
    { label: 'Title Gap', value: `+${gap}`, detail: 'points between P1 and P2' },
  ];

  const heroRace = nextRace ?? recentRace;

  return (
    <div className="home">
      {heroRace && <HeroRace race={heroRace} />}

      <section className="stats-grid">
        {stats.map((stat) => (
          <StatCard
            key={stat.label}
            label={stat.label}
            value={stat.value}
            detail={stat.detail}
            progress={stat.progress}
          />
        ))}
      </section>

      <section className="dashboard-grid">
        <ChampionshipLeader leader={leader} chasers={chasers} />
        {nextRace && <NextRaceCard race={nextRace} />}
        {recentRace && <RecentResult race={recentRace} drivers={drivers} />}
      </section>

      <p className="data-note">
        Live Formula 1 data for the {season.year} season via Jolpica F1 API.
      </p>
    </div>
  );
}

export default Home;
