import {
  CallHandler,
  ExecutionContext,
  HttpStatus,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { AppLogger } from '@poster-parlor-api/logger';
import { SuccessResponse } from '@poster-parlor-api/shared';
import { Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';

@Injectable()
export class ResponseInterceptor<T>
  implements NestInterceptor<T, SuccessResponse<T>>
{
  constructor(private readonly logger: AppLogger) {
    this.logger.setContext('Http');
  }

  intercept(
    context: ExecutionContext,
    next: CallHandler
  ): Observable<SuccessResponse<T>> {
    const ctx = context.switchToHttp();
    const req = ctx.getRequest<{
      method: string;
      url: string;
      ip?: string;
      headers: Record<string, any>;
      user?: { id?: string; sub?: string };
    }>();
    const res = ctx.getResponse<any>();

    const { method, url, ip, headers } = req;
    const userAgent = headers['user-agent'] || 'unknown';
    const user = req.user;
    const controller = context.getClass().name;
    const handler = context.getHandler().name;
    const startTime = Date.now();

    return next.handle().pipe(
      map((data: any) => {
        const statusCode = res.statusCode;
        const duration = Date.now() - startTime;

        const successResponse: SuccessResponse<T> = {
          success: true,
          message: data?.message || 'Request successful',
          data: data?.data !== undefined ? data.data : data,
          timestamp: new Date().toISOString(),
          path: url,
        };

        this.logger.logWithMetadata(
          `✓ ${method} ${url} ${statusCode} - ${duration}ms`,
          {
            method,
            url,
            statusCode,
            duration,
            userId: user?.id || user?.sub,
            ip: (headers['x-forwarded-for'] as string) || ip,
            userAgent,
            controller,
            handler,
          },
          'Http'
        );

        return successResponse;
      }),
      tap({
        error: (error: any) => {
          const duration = Date.now() - startTime;
          const statusCode = error?.status || HttpStatus.INTERNAL_SERVER_ERROR;

          this.logger.errorWithMetaData(
            `✗ ${method} ${url} ${statusCode} - ${duration}ms`,
            error instanceof Error ? error : new Error(String(error)),
            {
              method,
              url,
              statusCode,
              duration: `${duration}ms`,
              userId: user?.id || user?.sub,
              ip: (headers['x-forwarded-for'] as string) || ip,
              userAgent,
              controller,
              handler,
              error: error?.message,
            }
          );
        },
      })
    );
  }
}