import { useCallback, useEffect, useState } from 'react';
import EmptyState from '../../Components/EmptyState/EmptyState';
import PageLoader from '../../Components/PageLoader/PageLoader';
import { useAuth } from '../../hooks/useAuth';
import { ApiError } from '../../services/api/apiConfig';
import {
  deleteUserById,
  listAllUsers,
  patchUserProfile,
} from '../../services/api/authApi';
import type { AuthUser, UserRole } from '../../types/auth.types';
import '../../styles/auth.css';
import '../../styles/tables.css';

const ROLE_OPTIONS: UserRole[] = ['admin', 'member', 'viewer'];

function AdminDashboard() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listAllUsers();
      setUsers(list);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Failed to load users from backend.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function handleRoleChange(targetId: string, nextRole: UserRole) {
    setBusyId(targetId);
    setError(null);
    try {
      const updated = await patchUserProfile(targetId, { role: nextRole });
      setUsers((prev) => prev.map((u) => (u.id === targetId ? updated : u)));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to update user role.'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(targetId: string) {
    setBusyId(targetId);
    setError(null);
    try {
      await deleteUserById(targetId);
      setUsers((prev) => prev.filter((u) => u.id !== targetId));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to delete user.'
      );
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return <PageLoader />;
  }

  return (
    <div className="admin-page">
      <header className="page-header">
        <h1 className="page-title">Admin Dashboard</h1>
        <p className="page-subtitle">
          {users.length} registered {users.length === 1 ? 'user' : 'users'}
        </p>
      </header>

      {error && (
        <div className="auth-error" role="alert" style={{ marginBottom: '16px' }}>
          {error}
        </div>
      )}

      {users.length === 0 ? (
        <EmptyState
          title="No users found"
          message="Registered accounts will appear here."
          actionLabel="Refresh"
          onAction={() => void loadUsers()}
        />
      ) : (
        <div className="table-wrapper">
          <table className="standings-table">
            <thead>
              <tr>
                <th>Username</th>
                <th>Email</th>
                <th>Role</th>
                <th className="hide-sm">Joined</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = currentUser?.id === u.id;
                const isBusy = busyId === u.id;
                const isConfirming = confirmDeleteId === u.id;

                return (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.username}</strong>
                      {isSelf && ' (you)'}
                    </td>
                    <td>{u.email}</td>
                    <td>
                      <select
                        aria-label={`Role for ${u.username}`}
                        className="admin-role-select"
                        value={u.role}
                        disabled={isBusy || isSelf}
                        onChange={(e) =>
                          void handleRoleChange(u.id, e.target.value as UserRole)
                        }
                      >
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="hide-sm">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                    <td>
                      {isConfirming ? (
                        <div className="garage-sync-actions">
                          <button
                            type="button"
                            className="admin-delete-btn"
                            disabled={isBusy}
                            onClick={() => void handleDelete(u.id)}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="garage-sync-btn"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="admin-delete-btn"
                          disabled={isBusy || isSelf}
                          onClick={() => setConfirmDeleteId(u.id)}
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default AdminDashboard;
