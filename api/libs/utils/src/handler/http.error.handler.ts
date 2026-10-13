import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorResponse, HttpExceptionResponse } from '@poster-parlor-api/shared';

export function handleHttpError(
  exception: HttpException,
  path: string
): ErrorResponse {
  const response = exception.getResponse() as HttpExceptionResponse;
  const statusCode =
    exception.getStatus?.() ?? response.statusCode ?? HttpStatus.BAD_REQUEST;
  const message = response.message;
  const isValidationError = Array.isArray(message);

  return {
    success: false,
    message: isValidationError
      ? 'Validation failed'
      : typeof message === 'string'
        ? message
        : 'Bad Request',
    statusCode,
    path,
    timestamp: new Date().toISOString(),
    error: {
      code: response.error || 'HTTP_EXCEPTION',
      ...(isValidationError && {
        validationErrors: (message as string[]).map((msg: string) => ({
          field: msg.split(' ')[0] || 'unknown',
          message: msg,
        })),
      }),
    },
  };
}