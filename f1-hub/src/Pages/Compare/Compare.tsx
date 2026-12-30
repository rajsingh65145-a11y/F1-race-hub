import { useEffect } from 'react';
import '../../styles/controls.css';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import ComparisonBar from '../../Components/ComparisonBar/ComparisonBar';
import DriverAvatar from '../../Components/DriverAvatar/DriverAvatar';
import DriverSelect from '../../Components/DriverSelect/DriverSelect';
import PageLoader from '../../Components/PageLoader/PageLoader';
import EmptyState from '../../Components/EmptyState/EmptyState';
import { useF1Data } from '../../hooks/useF1Data';
import { getLastName } from '../../utils/names';
import type { Driver } from '../../types/f1';
import '../../styles/compare.css';

type StatKey = 'points' | 'wins' | 'podiums' | 'poles' | 'bestFinish';
type CompareWinner = 'a' | 'b' | 'tie';

interface StatRow {
  key: StatKey;
  label: string;
  higherIsBetter: boolean;
  prefix: string;
}

const statRows: StatRow[] = [
  { key: 'points', label: 'Points', higherIsBetter: true, prefix: '' },
  { key: 'wins', label: 'Wins', higherIsBetter: true, prefix: '' },
  { key: 'podiums', label: 'Podiums', higherIsBetter: true, prefix: '' },
  { key: 'poles', label: 'Poles', higherIsBetter: true, prefix: '' },
  { key: 'bestFinish', label: 'Best Finish', higherIsBetter: false, prefix: 'P' },
];

function compareStat(
  valueA: number,
  valueB: number,
  higherIsBetter: boolean
): { widthA: number; widthB: number; winner: CompareWinner } {
  let widthA = 0;
  let widthB = 0;
  let winner: CompareWinner = 'tie';

  if (higherIsBetter) {
    const max = Math.max(valueA, valueB);
    if (max > 0) {
      widthA = (valueA / max) * 100;
      widthB = (valueB / max) * 100;
    }
    if (valueA > valueB) {
      winner = 'a';
    } else if (valueB > valueA) {
      winner = 'b';
    }
  } else {
    const min = Math.min(valueA, valueB);
    if (valueA > 0 && valueB > 0) {
      widthA = (min / valueA) * 100;
      widthB = (min / valueB) * 100;
    }
    if (valueA < valueB) {
      winner = 'a';
    } else if (valueB < valueA) {
      winner = 'b';
    }
  }

  return { widthA, widthB, winner };
}

function MatchupSide({
  driver,
  align,
}: {
  driver: Driver;
  align: 'left' | 'right';
}) {
  return (
    <div className={`matchup-side matchup-side-${align}`}>
      <DriverAvatar name={driver.name} size="lg" />
      <div>
        <h2 className="matchup-name">{getLastName(driver.name)}</h2>
        <p className="card-muted">
          {driver.team} · #{driver.number}
        </p>
      </div>
    </div>
  );
}

function Compare() {
  const { loading, error, refresh, standings, seasonYear, ensureSeasonResults } =
    useF1Data();

  useEffect(() => {
    if (!loading && standings.length > 0) {
      void ensureSeasonResults();
    }
  }, [loading, standings.length, ensureSeasonResults]);

  const defaultA = standings[0]?.id ?? '';
  const defaultB = standings[1]?.id ?? '';
  const [savedAId, setDriverAId] = useLocalStorage('f1hub:compareA', defaultA);
  const [savedBId, setDriverBId] = useLocalStorage('f1hub:compareB', defaultB);

  if (loading && standings.length === 0) {
    return <PageLoader />;
  }

  if (error && standings.length === 0) {
    return (
      <EmptyState
        icon="⚠️"
        title="Unable to load drivers for comparison"
        message={error}
        actionLabel="Retry"
        onAction={refresh}
      />
    );
  }

  if (standings.length < 2) {
    return (
      <EmptyState
        title="Comparison unavailable"
        message="At least two drivers are needed to compare stats."
      />
    );
  }

  const driverAId = standings.some((d) => d.id === savedAId)
    ? savedAId
    : standings[0].id;
  const driverBId = standings.some((d) => d.id === savedBId && d.id !== driverAId)
    ? savedBId
    : (standings.find((d) => d.id !== driverAId) ?? standings[1]).id;

  const driverA = standings.find((d) => d.id === driverAId) ?? standings[0];
  const driverB = standings.find((d) => d.id === driverBId) ?? standings[1];

  const optionsA = standings.filter((d) => d.id !== driverBId);
  const optionsB = standings.filter((d) => d.id !== driverAId);

  const rows = statRows.map((stat) => {
    const valueA = driverA[stat.key];
    const valueB = driverB[stat.key];

    return {
      stat,
      valueA,
      valueB,
      ...compareStat(valueA, valueB, stat.higherIsBetter),
    };
  });

  const winsA = rows.filter((row) => row.winner === 'a').length;
  const winsB = rows.filter((row) => row.winner === 'b').length;

  let verdict = 'All square';
  if (winsA > winsB) {
    verdict = `${getLastName(driverA.name)} leads ${winsA}–${winsB}`;
  } else if (winsB > winsA) {
    verdict = `${getLastName(driverB.name)} leads ${winsB}–${winsA}`;
  }

  function handleSwap() {
    setDriverAId(driverBId);
    setDriverBId(driverAId);
  }

  return (
    <div className="compare-page">
      <header className="page-header">
        <h1 className="page-title">Compare</h1>
        <p className="page-subtitle">
          Pick two drivers and see who has the edge · {seasonYear} season
        </p>
      </header>

      <div className="compare-selects">
        <DriverSelect
          label="Driver A"
          value={driverAId}
          options={optionsA}
          onChange={setDriverAId}
        />

        <button className="swap-btn" onClick={handleSwap} aria-label="Swap drivers">
          ⇄
        </button>

        <DriverSelect
          label="Driver B"
          value={driverBId}
          options={optionsB}
          onChange={setDriverBId}
        />
      </div>

      <section className="matchup">
        <MatchupSide driver={driverA} align="left" />
        <span className="matchup-vs">VS</span>
        <MatchupSide driver={driverB} align="right" />
      </section>

      <div className="verdict">
        <strong>{verdict}</strong>
        <span>categories won · ties not counted</span>
      </div>

      <section className="compare-panel">
        {rows.map((row) => (
          <ComparisonBar
            key={row.stat.key}
            label={row.stat.label}
            displayA={`${row.stat.prefix}${row.valueA}`}
            displayB={`${row.stat.prefix}${row.valueB}`}
            widthA={row.widthA}
            widthB={row.widthB}
            winner={row.winner}
          />
        ))}
      </section>
    </div>
  );
}

export default Compare;
