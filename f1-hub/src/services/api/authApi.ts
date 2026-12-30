import { requestBackend, setInMemoryCsrfToken } from './apiConfig';
import type {
  AuthUser,
  LoginCredentials,
  RegisterPayload,
  UserRole,
} from '../../types/auth.types';

export async function registerAccount(payload: RegisterPayload): Promise<AuthUser> {
  const res = await requestBackend<AuthUser>('/auth/register', {
    method: 'POST',
    body: payload,
    retryOnExpired: false,
  });
  return res.data!;
}

export async function loginAccount(credentials: LoginCredentials): Promise<AuthUser> {
  const res = await requestBackend<AuthUser>('/auth/login', {
    method: 'POST',
    body: credentials,
    retryOnExpired: false,
  });
  return res.data!;
}

export async function getCurrentUser(signal?: AbortSignal): Promise<AuthUser> {
  const res = await requestBackend<AuthUser>('/auth/me', {
    method: 'GET',
    signal,
  });
  return res.data!;
}

export async function logoutAccount(): Promise<void> {
  try {
    await requestBackend('/auth/logout', {
      method: 'POST',
      retryOnExpired: false,
    });
  } finally {
    setInMemoryCsrfToken(null);
  }
}

export async function patchUserProfile(
  userId: string,
  updates: {
    username?: string;
    email?: string;
    role?: UserRole;
    favouriteDriver?: string;
    favouriteTeam?: string;
  }
): Promise<AuthUser> {
  const res = await requestBackend<AuthUser>(`/users/${userId}`, {
    method: 'PATCH',
    body: updates,
  });
  return res.data!;
}

export async function listAllUsers(): Promise<AuthUser[]> {
  const res = await requestBackend<AuthUser[]>('/users', {
    method: 'GET',
  });
  return res.data ?? [];
}

export async function deleteUserById(userId: string): Promise<void> {
  await requestBackend(`/users/${userId}`, {
    method: 'DELETE',
  });
}
