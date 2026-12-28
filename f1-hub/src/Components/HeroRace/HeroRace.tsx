import { Link } from 'react-router-dom';
import Countdown from '../Countdown/Countdown';
import type { Race } from '../../types/f1';

interface HeroRaceProps {
  race: Race;
}

function HeroRace({ race }: HeroRaceProps) {
  return (
    <section className="hero">
      <span className="hero-round">{race.round}</span>

      <div className="hero-content">
        <p className="hero-eyebrow">
          <span className="live-dot"></span>
          Next Grand Prix · Round {race.round}
        </p>

        <h1 className="hero-title">{race.name}</h1>

        <p className="hero-meta">
          {race.circuit} · {race.city}
        </p>
        <p className="hero-meta">{race.date}</p>

        <Countdown targetDate={race.raceDate} />

        <div className="hero-actions">
          <Link to={`/calendar/${race.id}`} className="btn btn-primary">
  Race Weekend
</Link>

        </div>
      </div>
    </section>
  );
}

export default HeroRace;