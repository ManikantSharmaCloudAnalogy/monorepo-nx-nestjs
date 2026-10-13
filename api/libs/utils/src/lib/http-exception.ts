import { HttpException, HttpStatus } from '@nestjs/common';

export class CustomHttpException extends HttpException {
  constructor(
    msg: string,
    statusCode: HttpStatus = HttpStatus.INTERNAL_SERVER_ERROR,
    code?: string,
    details?: any
  ) {
    super(
      {
        msg,
        code: code || 'INTERNAL_ERROR',
        details,
      },
      statusCode
    );
  }
}