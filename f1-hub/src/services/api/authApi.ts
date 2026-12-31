import { requestBackend, setInMemoryCsrfToken } from './apiConfig';
import type {
  AuthUser,
  LoginCredentials,
  RegisterPayload,
  ResetPasswordPayload,
  UserRole,
  VerifyResetOtpPayload,
  VerifyResetOtpResult,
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

export async function requestPasswordReset(email: string): Promise<string> {
  const res = await requestBackend<unknown>('/auth/forgot-password', {
    method: 'POST',
    body: { email },
    retryOnExpired: false,
  });
  return (
    res.message ||
    'If an account with that email exists, a verification code has been sent.'
  );
}

export async function verifyResetOtp(
  payload: VerifyResetOtpPayload
): Promise<VerifyResetOtpResult> {
  const res = await requestBackend<VerifyResetOtpResult>(
    '/auth/verify-reset-otp',
    {
      method: 'POST',
      body: payload,
      retryOnExpired: false,
    }
  );
  return res.data!;
}

export async function resetPasswordWithToken(
  payload: ResetPasswordPayload
): Promise<string> {
  const res = await requestBackend<unknown>('/auth/reset-password', {
    method: 'POST',
    body: payload,
    retryOnExpired: false,
  });
  return (
    res.message ||
    'Password has been reset successfully. Please sign in with your new password.'
  );
}
