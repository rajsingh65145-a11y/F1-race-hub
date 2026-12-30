import { Router } from 'express';
import {
  handleCreateUser,
  handleDeleteUser,
  handleGetUserById,
  handleGetUsers,
  handlePatchUser,
  handleReplaceUser,
} from '../controllers/userController.js';
import {
  authenticateUser,
  authorizeRoles,
  authorizeSelfOrAdmin,
} from '../middleware/authMiddleware.js';
import {
  validateUserIdParam,
  validateUsersQuery,
} from '../middleware/requestValidation.js';
import { methodNotAllowed } from '../utils/httpError.js';

const userRouter = Router();

userRouter.param('id', validateUserIdParam);

userRouter
  .route('/')
  .get(
    authenticateUser,
    authorizeRoles('admin'),
    validateUsersQuery,
    handleGetUsers
  )
  .post(authenticateUser, authorizeRoles('admin'), handleCreateUser)
  .all(methodNotAllowed(['GET', 'POST']));

userRouter
  .route('/:id')
  .get(authenticateUser, authorizeSelfOrAdmin, handleGetUserById)
  .put(authenticateUser, authorizeSelfOrAdmin, handleReplaceUser)
  .patch(authenticateUser, authorizeSelfOrAdmin, handlePatchUser)
  .delete(authenticateUser, authorizeRoles('admin'), handleDeleteUser)
  .all(methodNotAllowed(['GET', 'PUT', 'PATCH', 'DELETE']));

export default userRouter;
