import { randomUUID } from 'node:crypto';
import type {
  CreateUserInput,
  PatchUserInput,
  ReplaceUserInput,
  User,
  UserQueryFilters,
} from '../models/User.js';
import type { UserRepository } from '../services/userService.js';
import { HttpError } from '../utils/httpError.js';

const INITIAL_USERS: User[] = [
  {
    id: 'test-user-1',
    username: 'race_engineer',
    email: 'engineer@f1hub.local',
    role: 'admin',
    favouriteDriver: 'norris',
    favouriteTeam: 'mclaren',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'test-user-2',
    username: 'trackside_analyst',
    email: 'analyst@f1hub.local',
    role: 'member',
    favouriteDriver: 'leclerc',
    favouriteTeam: 'ferrari',
    createdAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
];

export function createTestUserRepository(): UserRepository & { reset: () => void } {
  let store: User[] = INITIAL_USERS.map((u) => ({ ...u }));

  return {
    reset() {
      store = INITIAL_USERS.map((u) => ({ ...u }));
    },

    async findMany(filters: UserQueryFilters): Promise<User[]> {
      let result = [...store];
      if (filters.role) {
        result = result.filter((u) => u.role === filters.role);
      }
      if (filters.limit !== undefined) {
        result = result.slice(0, filters.limit);
      }
      return result;
    },

    async findById(id: string): Promise<User | null> {
      return store.find((u) => u.id === id) ?? null;
    },

    async create(input: CreateUserInput): Promise<User> {
      if (store.some((u) => u.email === input.email)) {
        throw new HttpError(
          409,
          'DUPLICATE_EMAIL',
          'A user with this email already exists.'
        );
      }
      const now = new Date().toISOString();
      const user: User = {
        id: randomUUID(),
        username: input.username,
        email: input.email,
        role: input.role,
        favouriteDriver: input.favouriteDriver,
        favouriteTeam: input.favouriteTeam,
        createdAt: now,
        updatedAt: now,
      };
      store.push(user);
      return user;
    },

    async replace(id: string, input: ReplaceUserInput): Promise<User | null> {
      const idx = store.findIndex((u) => u.id === id);
      if (idx === -1) return null;
      if (store.some((u, i) => i !== idx && u.email === input.email)) {
        throw new HttpError(
          409,
          'DUPLICATE_EMAIL',
          'A user with this email already exists.'
        );
      }
      const existing = store[idx];
      const updated: User = {
        id: existing.id,
        username: input.username,
        email: input.email,
        role: input.role,
        favouriteDriver: input.favouriteDriver,
        favouriteTeam: input.favouriteTeam,
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
      };
      store[idx] = updated;
      return updated;
    },

    async patch(id: string, input: PatchUserInput): Promise<User | null> {
      const idx = store.findIndex((u) => u.id === id);
      if (idx === -1) return null;
      if (
        input.email !== undefined &&
        store.some((u, i) => i !== idx && u.email === input.email)
      ) {
        throw new HttpError(
          409,
          'DUPLICATE_EMAIL',
          'A user with this email already exists.'
        );
      }
      const existing = store[idx];
      const updated: User = {
        ...existing,
        ...(input.username !== undefined ? { username: input.username } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.favouriteDriver !== undefined
          ? { favouriteDriver: input.favouriteDriver }
          : {}),
        ...(input.favouriteTeam !== undefined
          ? { favouriteTeam: input.favouriteTeam }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      store[idx] = updated;
      return updated;
    },

    async delete(id: string): Promise<boolean> {
      const idx = store.findIndex((u) => u.id === id);
      if (idx === -1) return false;
      store.splice(idx, 1);
      return true;
    },
  };
}
