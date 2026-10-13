import { HttpStatus } from '@nestjs/common';
import { APIResponse } from '@poster-parlor-api/shared';
import { CustomHttpException } from './http-exception';

export class HttpResponse {
  private static createResponse<T>(
    success: boolean,
    message: string,
    statusCode: number,
    data?: T,
    error?: Error | string,
    path?: string
  ): APIResponse<T> {
    return {
      success,
      message,
      data,
      error: typeof error === 'string' ? new Error(error) : error,
      statusCode,
      timestamp: new Date().toISOString(),
      path: path || '',
    };
  }

  static success<T>(data: T, message = 'success', path?: string): APIResponse<T> {
    return this.createResponse(true, message, HttpStatus.OK, data, undefined, path);
  }

  static created<T>(
    data: T,
    message = 'Resource created successfully',
    path?: string
  ): APIResponse<T> {
    return this.createResponse(true, message, HttpStatus.CREATED, data, undefined, path);
  }

  static updated<T>(
    data: T,
    message = 'Resource updated successfully',
    path?: string
  ): APIResponse<T> {
    return this.createResponse(true, message, HttpStatus.OK, data, undefined, path);
  }

  static deleted<T>(
    data: T,
    message = 'Resource deleted successfully',
    path?: string
  ): APIResponse<T> {
    return this.createResponse(true, message, HttpStatus.OK, data, undefined, path);
  }

  static error<T = undefined>(
    message = 'Something went wrong',
    statusCode = HttpStatus.INTERNAL_SERVER_ERROR,
    error?: Error | string,
    path?: string
  ): APIResponse<T | undefined> {
    return this.createResponse<T | undefined>(false, message, statusCode, undefined, error, path);
  }
}

export class BadRequestException extends CustomHttpException {
  constructor(message = 'Bad Request', details?: any) {
    super(message, HttpStatus.BAD_REQUEST, 'BAD_REQUEST', details);
  }
}

export class UnauthorizedException extends CustomHttpException {
  constructor(message = 'Unauthorized', details?: any) {
    super(message, HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED', details);
  }
}

export class ForbiddenException extends CustomHttpException {
  constructor(message = 'Forbidden', details?: any) {
    super(message, HttpStatus.FORBIDDEN, 'FORBIDDEN', details);
  }
}

export class NotFoundException extends CustomHttpException {
  constructor(message = 'Resource not found', details?: any) {
    super(message, HttpStatus.NOT_FOUND, 'NOT_FOUND', details);
  }
}

export class ConflictException extends CustomHttpException {
  constructor(message = 'Conflict', details?: any) {
    super(message, HttpStatus.CONFLICT, 'CONFLICT', details);
  }
}

export class ValidationException extends CustomHttpException {
  constructor(message = 'Validation failed', validationErrors?: any[]) {
    super(message, HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_ERROR', validationErrors);
  }
}

