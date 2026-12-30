import { Link, useParams } from 'react-router-dom';
import RaceCard from '../../Components/RaceCard/RaceCard';
import StatCard from '../../Components/StatCard/StatCard';
import TrackLayout from '../../Components/TrackLayout/TrackLayout';
import PageLoader from '../../Components/PageLoader/PageLoader';
import EmptyState from '../../Components/EmptyState/EmptyState';
import { useF1Data } from '../../hooks/useF1Data';
import '../../styles/profile.css';
import '../../styles/circuits.css';
import '../../styles/cards.css';

function CircuitDetail() {
  const { circuitId } = useParams();
  const { loading, error, refresh, circuits, races, drivers, seasonYear } =
    useF1Data();

  if (loading && circuits.length === 0) {
    return <PageLoader />;
  }

  if (error && circuits.length === 0) {
    return (
      <EmptyState
        icon="⚠️"
        title="Unable to load circuit"
        message={error}
        actionLabel="Retry"
        onAction={refresh}
      />
    );
  }

  const circuit = circuits.find((c) => c.id === circuitId);

  if (!circuit) {
    return (
      <div className="profile-page">
        <Link to="/circuits" className="back-link">
          ← All circuits
        </Link>
        <p className="empty-message">Circuit not found.</p>
      </div>
    );
  }

  const circuitRaces = races.filter((race) => race.circuit === circuit.name);

  const stats = [
    { label: 'Length', value: circuit.length > 0 ? `${circuit.length} km` : '—' },
    { label: 'Laps', value: circuit.laps > 0 ? circuit.laps : '—' },
    { label: 'Turns', value: circuit.corners > 0 ? circuit.corners : '—' },
    {
      label: 'Race Distance',
      value: circuit.distance > 0 ? `${circuit.distance.toFixed(1)} km` : '—',
      detail: circuit.distance > 0 ? 'laps × length' : 'Not provided by API',
    },
    {
      label: 'Lap Record',
      value: circuit.lapRecord ? circuit.lapRecord.time : '—',
      detail: circuit.lapRecord
        ? `${circuit.lapRecord.driver} · ${circuit.lapRecord.year}`
        : 'Not available',
    },
  ];

  return (
    <div className="profile-page">
      <Link to="/circuits" className="back-link">
        ← All circuits
      </Link>

      <section className="circuit-hero">
        <div>
          <p className="profile-kicker">
            {circuit.city} · {circuit.country}
          </p>
          <h1 className="circuit-title">{circuit.name}</h1>
        </div>

        <TrackLayout key={circuit.id} circuit={circuit} animated />
      </section>

      <section className="profile-stats circuit-stats-grid">
        {stats.map((stat) => (
          <StatCard
            key={stat.label}
            label={stat.label}
            value={stat.value}
            detail={stat.detail}
          />
        ))}
      </section>

      <section className="profile-section">
        <h2 className="section-title">Grand Prix in {seasonYear}</h2>

        {circuitRaces.length === 0 ? (
          <p className="card-note">No race at this circuit in {seasonYear}.</p>
        ) : (
          <div className="circuit-races">
            {circuitRaces.map((race) => {
              const winnerId =
                race.results && race.results.length > 0
                  ? race.results[0].driverId
                  : null;
              const winner = drivers.find((driver) => driver.id === winnerId);

              return <RaceCard key={race.id} race={race} winner={winner} />;
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default CircuitDetail;
