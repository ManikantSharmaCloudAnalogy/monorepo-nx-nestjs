import { Error as MongoError } from 'mongoose';
import { ErrorResponse } from '@poster-parlor-api/shared';
import { HttpStatus } from '@nestjs/common';

export function handleValidationError(
  exception: MongoError.ValidationError,
  path: string
): ErrorResponse {
  const validationErrors = Object.values(exception.errors).map((err) => ({
    field: err.path,
    message: err.message,
  }));

  return {
    success: false,
    message: 'validation failed',
    statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
    path,
    timestamp: new Date().toISOString(),
    error: {
      code: 'validation_ERROR',
      validationErrors,
    },
  };
}