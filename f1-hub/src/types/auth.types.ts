export type UserRole = 'admin' | 'member' | 'viewer';

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  favouriteDriver?: string;
  favouriteTeam?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

export interface ForgotPasswordPayload {
  email: string;
}

export interface VerifyResetOtpPayload {
  email: string;
  otp: string;
}

export interface VerifyResetOtpResult {
  resetToken: string;
  expiresInMinutes: number;
}

export interface ResetPasswordPayload {
  resetToken: string;
  newPassword: string;
}
