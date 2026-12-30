import type { Request, Response } from 'express';
import {
  createUserFromPayload,
  deleteUser,
  getAllUsers,
  getUserById,
  parseUserQueryFilters,
  patchUserFromPayload,
  replaceUserFromPayload,
} from '../services/userService.js';
import { HttpError } from '../utils/httpError.js';

function assertNoPrivilegeEscalation(req: Request): void {
  if (
    req.authUser?.role !== 'admin' &&
    typeof req.body === 'object' &&
    req.body !== null &&
    'role' in req.body &&
    (req.body as Record<string, unknown>).role !== undefined &&
    (req.body as Record<string, unknown>).role !== req.authUser?.role
  ) {
    throw new HttpError(
      403,
      'PRIVILEGE_ESCALATION_FORBIDDEN',
      'Only administrators can change user roles.'
    );
  }
}

function extractId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? raw[0] : raw;
}

export async function handleGetUsers(req: Request, res: Response): Promise<void> {
  const filters = parseUserQueryFilters({
    role: req.query.role,
    limit: req.query.limit,
  });
  const users = await getAllUsers(filters);

  res.status(200).json({
    success: true,
    count: users.length,
    data: users,
  });
}

export async function handleGetUserById(
  req: Request,
  res: Response
): Promise<void> {
  const user = await getUserById(extractId(req));

  res.status(200).json({
    success: true,
    data: user,
  });
}

export async function handleCreateUser(
  req: Request,
  res: Response
): Promise<void> {
  const created = await createUserFromPayload(req.body);

  res.status(201).json({
    success: true,
    data: created,
  });
}

export async function handleReplaceUser(
  req: Request,
  res: Response
): Promise<void> {
  assertNoPrivilegeEscalation(req);
  const replaced = await replaceUserFromPayload(extractId(req), req.body);

  res.status(200).json({
    success: true,
    data: replaced,
  });
}

export async function handlePatchUser(
  req: Request,
  res: Response
): Promise<void> {
  assertNoPrivilegeEscalation(req);
  const updated = await patchUserFromPayload(extractId(req), req.body);

  res.status(200).json({
    success: true,
    data: updated,
  });
}

export async function handleDeleteUser(
  req: Request,
  res: Response
): Promise<void> {
  await deleteUser(extractId(req));
  res.status(204).end();
}
