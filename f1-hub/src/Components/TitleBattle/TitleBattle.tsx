import { useEffect, useState } from 'react';
import BattleCard from '../BattleCard/BattleCard';
import DriverSelect from '../DriverSelect/DriverSelect';
import GapBars from '../GapBars/GapBars';
import PositionStrip from '../PositionStrip/PositionStrip';
import ProgressionChart from '../ProgressionChart/ProgressionChart';
import StatCard from '../StatCard/StatCard';
import TitleChances from '../TitleChances/TitleChances';
import EmptyState from '../EmptyState/EmptyState';
import { useF1Data } from '../../hooks/useF1Data';
import { getLastName } from '../../utils/names';
import { getPositionsByRound } from '../../utils/progression';
import type { TitleChanceRow } from '../TitleChances/TitleChances';
import '../../styles/battle.css';
import '../../styles/cards.css';

function TitleBattle() {
  const { standings, progression, races, resultsLoading, ensureSeasonResults } =
    useF1Data();

  useEffect(() => {
    void ensureSeasonResults();
  }, [ensureSeasonResults]);

  const contenders = standings.filter((driver) =>
    progression.some((row) => row.driverId === driver.id)
  );

  const [idA, setIdA] = useState('');
  const [idB, setIdB] = useState('');

  useEffect(() => {
    if (contenders.length >= 2) {
      if (!idA || !contenders.some((d) => d.id === idA)) {
        setIdA(contenders[0].id);
      }
      if (!idB || !contenders.some((d) => d.id === idB)) {
        setIdB(contenders[1].id);
      }
    }
  }, [contenders, idA, idB]);

  if (resultsLoading && progression.length === 0) {
    return <p className="card-note">Loading round-by-round championship data…</p>;
  }

  if (contenders.length < 2 || progression.length === 0) {
    return (
      <EmptyState
        title="Title battle unavailable"
        message="Round-by-round progression will appear once race results are available for this season."
      />
    );
  }

  const titleLeader = contenders[0];
  const positionsByRound = getPositionsByRound(progression);

  const stripRows = contenders.map((driver) => ({
    driverId: driver.id,
    name: getLastName(driver.name),
    positions: positionsByRound[driver.id],
  }));

  const upcomingRaces = races.filter((race) => race.status === 'upcoming');
  const maxAvailable = upcomingRaces.reduce(
    (total, race) => total + 25 + (race.sprint ? 8 : 0),
    0
  );

  const maxWeekend = Math.max(
    1,
    ...progression.map((row) => Math.max(0, ...row.points))
  );

  const chanceRows: TitleChanceRow[] = contenders.map((driver) => {
    const gap = titleLeader.points - driver.points;
    const maxPossible = driver.points + maxAvailable;

    let difficulty = 0;
    if (maxAvailable > 0) {
      difficulty = Math.min(gap / maxAvailable, 1) * 100;
    } else if (gap > 0) {
      difficulty = 100;
    }

    return {
      driver,
      gap,
      maxPossible,
      canWin: maxPossible > titleLeader.points,
      difficulty,
    };
  });

  const resolvedIdA = contenders.some((d) => d.id === idA) ? idA : contenders[0].id;
  const resolvedIdB = contenders.some((d) => d.id === idB) ? idB : contenders[1].id;

  const driverA = contenders.find((d) => d.id === resolvedIdA);
  const driverB = contenders.find((d) => d.id === resolvedIdB);
  const seriesA = progression.find((row) => row.driverId === resolvedIdA);
  const seriesB = progression.find((row) => row.driverId === resolvedIdB);

  const optionsA = contenders.filter((d) => d.id !== resolvedIdB);
  const optionsB = contenders.filter((d) => d.id !== resolvedIdA);

  if (!driverA || !driverB || !seriesA || !seriesB) {
    return null;
  }

  const nameA = getLastName(driverA.name);
  const nameB = getLastName(driverB.name);

  const roundLabels = seriesA.cumulative.map((_, index) => {
    const race = races.find((r) => r.round === index + 1);
    return race ? `Round ${index + 1} · ${race.name}` : `Round ${index + 1}`;
  });

  const gaps = seriesA.cumulative.map(
    (points, index) => points - seriesB.cumulative[index]
  );
  const currentGap = gaps[gaps.length - 1] ?? 0;
  const roundsLedA = gaps.filter((gap) => gap > 0).length;
  const roundsLedB = gaps.filter((gap) => gap < 0).length;

  let leadChanges = 0;
  let previousLeader = 0;

  gaps.forEach((gap) => {
    const leader = Math.sign(gap);

    if (leader !== 0 && previousLeader !== 0 && leader !== previousLeader) {
      leadChanges += 1;
    }

    if (leader !== 0) {
      previousLeader = leader;
    }
  });

  let gapDetail = 'Level on points';
  if (currentGap > 0) {
    gapDetail = `${nameA} ahead`;
  } else if (currentGap < 0) {
    gapDetail = `${nameB} ahead`;
  }

  return (
    <div>
      <div className="battle-selects">
        <DriverSelect
          label="Driver A"
          value={resolvedIdA}
          options={optionsA}
          onChange={setIdA}
        />
        <DriverSelect
          label="Driver B"
          value={resolvedIdB}
          options={optionsB}
          onChange={setIdB}
        />
      </div>

      <div className="battle-stats">
        <StatCard
          label={`Gap after round ${gaps.length}`}
          value={`${currentGap > 0 ? '+' : ''}${currentGap}`}
          detail={gapDetail}
        />
        <StatCard
          label="Rounds led"
          value={`${roundsLedA}–${roundsLedB}`}
          detail={`${nameA} – ${nameB}`}
        />
        <StatCard
          label="Lead changes"
          value={leadChanges}
          detail="between the two"
        />
      </div>

      <section className="battle-panel">
        <h2 className="battle-panel-title">Points progression</h2>

        <div className="chart-legend">
          <span className="chart-legend-item">
            <span className="legend-swatch legend-swatch-a"></span>
            {nameA}
          </span>
          <span className="chart-legend-item">
            <span className="legend-swatch legend-swatch-b"></span>
            {nameB}
          </span>
          <span className="chart-legend-item">
            <span className="legend-swatch legend-swatch-dim"></span>
            Other contenders
          </span>
        </div>

        <ProgressionChart
          series={progression}
          idA={resolvedIdA}
          idB={resolvedIdB}
          nameA={nameA}
          nameB={nameB}
          roundLabels={roundLabels}
        />
      </section>

      <section className="battle-panel">
        <h2 className="battle-panel-title">Gap after each round</h2>
        <p className="battle-panel-note">
          Above the line: {nameA} ahead · Below the line: {nameB} ahead
        </p>

        <GapBars
          gaps={gaps}
          nameA={nameA}
          nameB={nameB}
          roundLabels={roundLabels}
        />
      </section>

      <h2 className="section-title battle-heading">Position after each round</h2>
      <section className="battle-panel">
        <p className="battle-panel-note">
          Among the top {contenders.length} drivers · P1, P2 and P3 are highlighted
        </p>
        <PositionStrip rows={stripRows} roundLabels={roundLabels} />
      </section>

      <h2 className="section-title battle-heading">Battle cards</h2>
      <div className="battle-cards">
        {contenders.slice(0, 3).map((driver, index) => {
          const row = progression.find((r) => r.driverId === driver.id);

          if (!row) {
            return null;
          }

          return (
            <BattleCard
              key={driver.id}
              driver={driver}
              row={row}
              position={index + 1}
              leaderPoints={titleLeader.points}
              maxWeekend={maxWeekend}
            />
          );
        })}
      </div>

      <h2 className="section-title battle-heading">
        Who can still win the title?
      </h2>
      <section className="battle-panel">
        <p className="battle-panel-note">
          {upcomingRaces.length} races left · {maxAvailable} points still available
        </p>
        <TitleChances rows={chanceRows} />
      </section>
    </div>
  );
}

export default TitleBattle;
