import {
  applyDecorators,
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '../../../models/src/schema';
import { JwtAuthGuard } from "../guards/jwt-auth.guard";
import { RoleGuard } from "../guards/role.guard";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

type RequestWithUser = {
  user?: AuthenticatedUser;
};

export const IS_PUBLIC = 'isPublic';
export const ROLE_KEY = 'roles';
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const Roles = (...roles: UserRole[]) => {
  if (!roles || roles.length === 0) {
    throw new Error('Roles decorator requires at least one role');
  }
  return SetMetadata(ROLE_KEY, roles);
};

export const Auth = (...roles: UserRole[]) => {
  if (roles.length > 0) {
    const invalidRoles = roles.filter((role) => typeof role !== 'string' || !role);
    if (invalidRoles.length > 0) {
      throw new Error(`Invalid roles provided: ${invalidRoles.join(', ')}`);
    }
  }

  if (roles.length === 0) {
    return applyDecorators(UseGuards(JwtAuthGuard));
  }

  return applyDecorators(UseGuards(JwtAuthGuard, RoleGuard), Roles(...roles));
};

export const CurrentUser = createParamDecorator(
  (
    data: keyof AuthenticatedUser | undefined,
    context: ExecutionContext,
  ): AuthenticatedUser | AuthenticatedUser[keyof AuthenticatedUser] => {
    try {
      const request = context.switchToHttp().getRequest<RequestWithUser>();
      const user = request.user;

      if (!user) {
        throw new UnauthorizedException('Login Required to access this resource');
      }

      if (typeof user !== 'object' || !user.id || !user.email || !user.role) {
        throw new UnauthorizedException('Invalid user object in request');
      }

      if (data) {
        const value = user[data];
        if (value === undefined || value === null) {
          throw new UnauthorizedException(`User property '${data}' not found`);
        }
        return value;
      }

      return user;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException('Failed to extract user from request');
    }
  },
);
