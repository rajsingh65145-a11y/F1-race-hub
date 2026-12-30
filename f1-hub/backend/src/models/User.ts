export type UserRole = 'admin' | 'member' | 'viewer';

export const VALID_USER_ROLES: readonly UserRole[] = ['admin', 'member', 'viewer'];

export const USER_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
export const USER_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface User {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  favouriteDriver?: string;
  favouriteTeam?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserInput {
  username: string;
  email: string;
  role: UserRole;
  favouriteDriver?: string;
  favouriteTeam?: string;
}

export interface ReplaceUserInput {
  username: string;
  email: string;
  role: UserRole;
  favouriteDriver?: string;
  favouriteTeam?: string;
}

export interface PatchUserInput {
  username?: string;
  email?: string;
  role?: UserRole;
  favouriteDriver?: string;
  favouriteTeam?: string;
}

export interface UserQueryFilters {
  role?: UserRole;
  limit?: number;
}

export function isValidUserRole(value: unknown): value is UserRole {
  return (
    typeof value === 'string' &&
    VALID_USER_ROLES.includes(value as UserRole)
  );
}

export function isValidUserId(id: unknown): id is string {
  return typeof id === 'string' && USER_ID_REGEX.test(id);
}
