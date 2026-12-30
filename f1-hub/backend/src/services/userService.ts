import { Prisma, type User as PrismaUser } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import {
  isValidUserId,
  isValidUserRole,
  USER_EMAIL_REGEX,
  type CreateUserInput,
  type PatchUserInput,
  type ReplaceUserInput,
  type User,
  type UserQueryFilters,
  type UserRole,
} from '../models/User.js';
import { HttpError } from '../utils/httpError.js';

export type {
  CreateUserInput,
  PatchUserInput,
  ReplaceUserInput,
  User,
  UserQueryFilters,
  UserRole,
};

export interface UserRepository {
  findMany(filters: UserQueryFilters): Promise<User[]>;
  findById(id: string): Promise<User | null>;
  create(input: CreateUserInput): Promise<User>;
  replace(id: string, input: ReplaceUserInput): Promise<User | null>;
  patch(id: string, input: PatchUserInput): Promise<User | null>;
  delete(id: string): Promise<boolean>;
}

function mapPrismaUser(row: PrismaUser): User {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    role: row.role as UserRole,
    ...(row.favouriteDriver ? { favouriteDriver: row.favouriteDriver } : {}),
    ...(row.favouriteTeam ? { favouriteTeam: row.favouriteTeam } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function handlePrismaError(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      throw new HttpError(
        409,
        'DUPLICATE_EMAIL',
        'A user with this email already exists.'
      );
    }
    if (err.code === 'P2025') {
      throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
    }
  }
  throw err;
}

const prismaUserRepository: UserRepository = {
  async findMany(filters: UserQueryFilters): Promise<User[]> {
    const rows = await prisma.user.findMany({
      where: filters.role ? { role: filters.role } : undefined,
      take: filters.limit,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(mapPrismaUser);
  },

  async findById(id: string): Promise<User | null> {
    const row = await prisma.user.findUnique({ where: { id } });
    return row ? mapPrismaUser(row) : null;
  },

  async create(input: CreateUserInput): Promise<User> {
    try {
      const row = await prisma.user.create({
        data: {
          username: input.username,
          email: input.email,
          role: input.role,
          favouriteDriver: input.favouriteDriver ?? null,
          favouriteTeam: input.favouriteTeam ?? null,
        },
      });
      return mapPrismaUser(row);
    } catch (err) {
      handlePrismaError(err);
    }
  },

  async replace(id: string, input: ReplaceUserInput): Promise<User | null> {
    try {
      const row = await prisma.user.update({
        where: { id },
        data: {
          username: input.username,
          email: input.email,
          role: input.role,
          favouriteDriver: input.favouriteDriver ?? null,
          favouriteTeam: input.favouriteTeam ?? null,
        },
      });
      return mapPrismaUser(row);
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2025'
      ) {
        return null;
      }
      handlePrismaError(err);
    }
  },

  async patch(id: string, input: PatchUserInput): Promise<User | null> {
    try {
      const row = await prisma.user.update({
        where: { id },
        data: {
          ...(input.username !== undefined ? { username: input.username } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.role !== undefined ? { role: input.role } : {}),
          ...(input.favouriteDriver !== undefined
            ? { favouriteDriver: input.favouriteDriver }
            : {}),
          ...(input.favouriteTeam !== undefined
            ? { favouriteTeam: input.favouriteTeam }
            : {}),
        },
      });
      return mapPrismaUser(row);
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2025'
      ) {
        return null;
      }
      handlePrismaError(err);
    }
  },

  async delete(id: string): Promise<boolean> {
    try {
      await prisma.user.delete({ where: { id } });
      return true;
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2025'
      ) {
        return false;
      }
      handlePrismaError(err);
    }
  },
};

let activeRepository: UserRepository = prismaUserRepository;

export function setUserRepository(repo: UserRepository): void {
  activeRepository = repo;
}

export function resetUserRepository(): void {
  activeRepository = prismaUserRepository;
}

function assertObjectPayload(payload: unknown): Record<string, unknown> {
  if (payload === undefined) {
    throw new HttpError(400, 'EMPTY_BODY', 'Request body is required.');
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new HttpError(
      400,
      'INVALID_PAYLOAD',
      'Request body must be a JSON object.'
    );
  }
  return payload as Record<string, unknown>;
}

function validateUsername(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.trim().length < 2 ||
    value.trim().length > 50
  ) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Field "username" is required and must be between 2 and 50 characters.'
    );
  }
  return value.trim();
}

function validateEmail(value: unknown): string {
  if (typeof value !== 'string' || !USER_EMAIL_REGEX.test(value.trim())) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Field "email" is required and must be a valid email address.'
    );
  }
  return value.trim().toLowerCase();
}

function validateRole(value: unknown): UserRole {
  if (!isValidUserRole(value)) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Field "role" must be one of: admin, member, viewer.'
    );
  }
  return value;
}

function validateOptionalString(
  value: unknown,
  field: string
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      `Field "${field}" must be a non-empty string when provided.`
    );
  }
  return value.trim();
}

export function validateUserIdOrThrow(id: unknown): string {
  if (!isValidUserId(id)) {
    throw new HttpError(400, 'INVALID_ID', 'Invalid user ID format.');
  }
  return id;
}

export function parseUserQueryFilters(query: {
  role?: unknown;
  limit?: unknown;
}): UserQueryFilters {
  const filters: UserQueryFilters = {};

  if (query.role !== undefined) {
    filters.role = validateRole(query.role);
  }

  if (query.limit !== undefined) {
    const parsed = Number(query.limit);
    if (
      typeof query.limit !== 'string' ||
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      parsed > 100
    ) {
      throw new HttpError(
        400,
        'INVALID_QUERY',
        'Query parameter "limit" must be an integer between 1 and 100.'
      );
    }
    filters.limit = parsed;
  }

  return filters;
}

export async function getAllUsers(
  filters: UserQueryFilters = {}
): Promise<User[]> {
  return activeRepository.findMany(filters);
}

export async function getUserById(id: string): Promise<User> {
  validateUserIdOrThrow(id);
  const user = await activeRepository.findById(id);
  if (!user) {
    throw new HttpError(404, 'USER_NOT_FOUND', `User "${id}" not found.`);
  }
  return user;
}

export async function createUserFromPayload(payload: unknown): Promise<User> {
  const body = assertObjectPayload(payload);
  const input: CreateUserInput = {
    username: validateUsername(body.username),
    email: validateEmail(body.email),
    role: body.role !== undefined ? validateRole(body.role) : 'member',
    favouriteDriver: validateOptionalString(
      body.favouriteDriver,
      'favouriteDriver'
    ),
    favouriteTeam: validateOptionalString(body.favouriteTeam, 'favouriteTeam'),
  };
  return activeRepository.create(input);
}

export async function replaceUserFromPayload(
  id: string,
  payload: unknown
): Promise<User> {
  validateUserIdOrThrow(id);
  const body = assertObjectPayload(payload);
  const input: ReplaceUserInput = {
    username: validateUsername(body.username),
    email: validateEmail(body.email),
    role: validateRole(body.role),
    favouriteDriver: validateOptionalString(
      body.favouriteDriver,
      'favouriteDriver'
    ),
    favouriteTeam: validateOptionalString(body.favouriteTeam, 'favouriteTeam'),
  };

  const replaced = await activeRepository.replace(id, input);
  if (!replaced) {
    throw new HttpError(404, 'USER_NOT_FOUND', `User "${id}" not found.`);
  }
  return replaced;
}

export async function patchUserFromPayload(
  id: string,
  payload: unknown
): Promise<User> {
  validateUserIdOrThrow(id);
  const body = assertObjectPayload(payload);
  const input: PatchUserInput = {};

  if (body.username !== undefined) {
    input.username = validateUsername(body.username);
  }
  if (body.email !== undefined) {
    input.email = validateEmail(body.email);
  }
  if (body.role !== undefined) {
    input.role = validateRole(body.role);
  }
  if (body.favouriteDriver !== undefined) {
    input.favouriteDriver = validateOptionalString(
      body.favouriteDriver,
      'favouriteDriver'
    );
  }
  if (body.favouriteTeam !== undefined) {
    input.favouriteTeam = validateOptionalString(
      body.favouriteTeam,
      'favouriteTeam'
    );
  }

  if (Object.keys(input).length === 0) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'At least one editable user field must be provided for PATCH.'
    );
  }

  const updated = await activeRepository.patch(id, input);
  if (!updated) {
    throw new HttpError(404, 'USER_NOT_FOUND', `User "${id}" not found.`);
  }
  return updated;
}

export async function deleteUser(id: string): Promise<void> {
  validateUserIdOrThrow(id);
  const deleted = await activeRepository.delete(id);
  if (!deleted) {
    throw new HttpError(404, 'USER_NOT_FOUND', `User "${id}" not found.`);
  }
}
