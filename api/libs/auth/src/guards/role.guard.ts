import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { UserRole } from '@poster-parlor-api/models';
import { CustomHttpException, ForbiddenException } from '@poster-parlor-api/utils';

type RequestWithUser = {
  user?: {
    role?: UserRole;
    email?: string;
  };
};

@Injectable()
export class RoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean | Promise<boolean> | Observable<boolean> {
    try {
      const requiredRole = this.reflector.getAllAndOverride<UserRole[]>(
        'roles',
        [context.getHandler(), context.getClass()],
      );

      if (!requiredRole || requiredRole.length === 0) {
        return true;
      }

      if (!Array.isArray(requiredRole)) {
        throw new CustomHttpException('You are not authorized to access this resource', 500);
      }

      const request = context.switchToHttp().getRequest<RequestWithUser>();
      const user = request.user;

      if (!user) {
        throw new ForbiddenException('You are not authorized to access this resource');
      }

      const hasRole = requiredRole.some((role) => user.role === role);

      const isApprovedAdmin =
        user.role === UserRole.ADMIN &&
        user.email?.toLowerCase().endsWith('@cloudanalogy.com');

      if (!hasRole || (requiredRole.includes(UserRole.ADMIN) && !isApprovedAdmin)) {
        throw new ForbiddenException(
          'Access denied. Admin access requires an @cloudanalogy.com account.',
        );
      }

      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw error;
      }

      throw new ForbiddenException('Role validation failed');
    }
  }
}