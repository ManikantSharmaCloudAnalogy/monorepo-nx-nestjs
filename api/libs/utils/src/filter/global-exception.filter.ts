import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { AppLogger } from '@poster-parlor-api/logger';
import { ErrorResponse } from '@poster-parlor-api/shared';
import { Error as MongooseError } from 'mongoose';
import { handleHttpError } from '../handler/http.error.handler';
import { handleValidationError } from '../handler/validation-error.handler';
import { handleMongoError } from '../handler/mongo-error.handler';
import { handleGenericError } from '../handler/generic-error.handler';
import { formatStackTrace } from './parseStackTrace';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: AppLogger) {
    this.logger.setContext('Http');
  }

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse();
    const req = ctx.getRequest();
    const path = req.url;
    const errorResponse = this.resolveError(exception, path);

    const metadata: Record<string, unknown> = {
      statusCode: errorResponse.statusCode,
      errorCode: errorResponse.error.code,
      path,
      method: req.method,
      timestamp: errorResponse.timestamp,
    };
    if (process.env['NODE_ENV'] === 'development') {
      if (exception instanceof Error) {
        const stackFrames = formatStackTrace(exception, 3);
        if (stackFrames.length > 0) {
          metadata['trace'] = stackFrames;
        }
        if (errorResponse.error.details) {
          metadata['details'] = errorResponse.error.details;
        }
        if (errorResponse.error.validationErrors) {
          metadata['validationErrors'] = errorResponse.error.validationErrors;
        }
      }
    }
    const logMessage = `${req.method} ${path} - ${errorResponse.statusCode} - ${errorResponse.message}`;

    if (exception instanceof Error) {
      this.logger.errorWithMetaData(logMessage, exception, metadata);
    } else {
      this.logger.errorWithMetaData(
        logMessage,
        new Error(String(exception)),
        metadata
      );
    }

    res.status(errorResponse.statusCode).json(errorResponse);
  }

  private resolveError(exception: unknown, path: string): ErrorResponse {
    if (exception instanceof HttpException) {
      return handleHttpError(exception, path);
    }

    if (exception instanceof MongooseError.ValidationError) {
      return handleValidationError(exception, path);
    }

    if (exception instanceof MongooseError.CastError) {
      return handleMongoError(exception as any, path);
    }

    if (typeof exception === 'object' && exception !== null && 'code' in exception) {
      const mongoLikeError = exception as { code?: number };
      if (typeof mongoLikeError.code === 'number') {
        return handleMongoError(exception as any, path);
      }
    }

    return handleGenericError(exception, path);
  }
}``