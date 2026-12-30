import { useMemo, useState } from 'react';
import CircuitCard from '../../Components/CircuitCard/CircuitCard';
import DriverCard from '../../Components/DriverCard/DriverCard';
import GarageSelect from '../../Components/GarageSelect/GarageSelect';
import TeamCard from '../../Components/TeamCard/TeamCard';
import PageLoader from '../../Components/PageLoader/PageLoader';
import EmptyState from '../../Components/EmptyState/EmptyState';
import { useAuth } from '../../hooks/useAuth';
import { useF1Data } from '../../hooks/useF1Data';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import { patchUserProfile } from '../../services/api/authApi';
import { ApiError } from '../../services/api/apiConfig';
import '../../styles/garage.css';
import '../../styles/cards.css';
import '../../styles/circuits.css';
import '../../styles/auth.css';

function Garage() {
  const { loading, error, refresh, standings, constructorStandings, circuits } =
    useF1Data();
  const { user, isAuthenticated, setUser } = useAuth();

  const [driverId, setDriverId] = useLocalStorage<string | null>(
    'f1hub:favouriteDriver',
    null
  );
  const [teamId, setTeamId] = useLocalStorage<string | null>(
    'f1hub:favouriteTeam',
    null
  );
  const [circuitId, setCircuitId] = useLocalStorage<string | null>(
    'f1hub:favouriteCircuit',
    null
  );

  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const driverOptions = useMemo(
    () =>
      standings.map((driver) => ({
        id: driver.id,
        label: `${driver.name} · ${driver.team}`,
      })),
    [standings]
  );

  const teamOptions = useMemo(
    () =>
      constructorStandings.map((team) => ({
        id: team.id,
        label: team.name,
      })),
    [constructorStandings]
  );

  const circuitOptions = useMemo(
    () =>
      circuits.map((circuit) => ({
        id: circuit.id,
        label: `${circuit.name} · ${circuit.country}`,
      })),
    [circuits]
  );

  if (loading && standings.length === 0) {
    return <PageLoader />;
  }

  if (error && standings.length === 0) {
    return (
      <EmptyState
        icon="⚠️"
        title="Unable to load garage options"
        message={error}
        actionLabel="Retry"
        onAction={refresh}
      />
    );
  }

  const driver = standings.find((d) => d.id === driverId);
  const teamIndex = constructorStandings.findIndex((t) => t.id === teamId);
  const team = teamIndex >= 0 ? constructorStandings[teamIndex] : null;
  const circuit = circuits.find((c) => c.id === circuitId);

  const accountDriver = user?.favouriteDriver ?? null;
  const accountTeam = user?.favouriteTeam ?? null;
  const hasDifferences =
    isAuthenticated &&
    user &&
    ((driverId ?? null) !== accountDriver || (teamId ?? null) !== accountTeam);

  async function handleSaveLocalToAccount() {
    if (!user) return;
    setSyncing(true);
    setSyncError(null);
    setSyncMessage(null);
    try {
      const updated = await patchUserProfile(user.id, {
        ...(driverId ? { favouriteDriver: driverId } : {}),
        ...(teamId ? { favouriteTeam: teamId } : {}),
      });
      setUser(updated);
      setSyncMessage('Local garage favourites saved to your account.');
    } catch (err) {
      setSyncError(
        err instanceof ApiError ? err.message : 'Failed to sync garage to account.'
      );
    } finally {
      setSyncing(false);
    }
  }

  function handleLoadAccountToLocal() {
    if (!user) return;
    setSyncError(null);
    setDriverId(user.favouriteDriver ?? null);
    setTeamId(user.favouriteTeam ?? null);
    setSyncMessage('Account favourites loaded into this browser.');
  }

  function handleClear() {
    setDriverId(null);
    setTeamId(null);
    setCircuitId(null);
  }

  return (
    <div className="garage-page">
      <header className="page-header">
        <h1 className="page-title">My Garage</h1>
        <p className="page-subtitle">
          Pick your favourites. They are saved in this browser, so they are
          still here after a refresh.
        </p>
      </header>

      {isAuthenticated && user && hasDifferences && (
        <section className="garage-sync-banner" aria-label="Account garage sync">
          <div>
            <strong>Account sync available</strong>
            <p className="card-muted">
              Your browser favourites differ from your {user.username} account.
              Choose how you want to merge them:
            </p>
          </div>
          <div className="garage-sync-actions">
            <button
              type="button"
              className="garage-sync-btn garage-sync-btn-primary"
              disabled={syncing}
              onClick={() => void handleSaveLocalToAccount()}
            >
              {syncing ? 'Saving…' : 'Save Local to Account'}
            </button>
            {(accountDriver || accountTeam) && (
              <button
                type="button"
                className="garage-sync-btn"
                disabled={syncing}
                onClick={handleLoadAccountToLocal}
              >
                Use Account Favourites
              </button>
            )}
          </div>
        </section>
      )}

      {syncMessage && <p className="card-note">{syncMessage}</p>}
      {syncError && (
        <div className="auth-error" role="alert" style={{ marginBottom: '16px' }}>
          {syncError}
        </div>
      )}

      <div className="garage-grid">
        <section className="garage-slot">
          <GarageSelect
            label="Favourite driver"
            value={driver ? driver.id : ''}
            options={driverOptions}
            onChange={setDriverId}
            emptyLabel="No favourite driver"
          />

          {driver ? (
            <DriverCard driver={driver} position={standings.indexOf(driver) + 1} />
          ) : (
            <div className="garage-empty">Pick a driver above to see them here.</div>
          )}
        </section>

        <section className="garage-slot">
          <GarageSelect
            label="Favourite team"
            value={team ? team.id : ''}
            options={teamOptions}
            onChange={setTeamId}
            emptyLabel="No favourite team"
          />

          {team ? (
            <TeamCard team={team} position={teamIndex + 1} />
          ) : (
            <div className="garage-empty">Pick a team above to see it here.</div>
          )}
        </section>

        <section className="garage-slot">
          <GarageSelect
            label="Favourite circuit"
            value={circuit ? circuit.id : ''}
            options={circuitOptions}
            onChange={setCircuitId}
            emptyLabel="No favourite circuit"
          />

          {circuit ? (
            <CircuitCard circuit={circuit} />
          ) : (
            <div className="garage-empty">Pick a circuit above to see it here.</div>
          )}
        </section>
      </div>

      <button
        className="garage-clear"
        onClick={handleClear}
        disabled={!driver && !team && !circuit}
      >
        Clear my garage
      </button>
    </div>
  );
}

export default Garage;
