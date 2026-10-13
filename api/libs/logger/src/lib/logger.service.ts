import { Injectable } from '@nestjs/common';
import { LoggerService as NestLoggerService } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';

@Injectable()
export class AppLogger implements NestLoggerService {
  private context?: string;

  constructor(private readonly moduleRef: ModuleRef) {}

  private get winstonLogger(): Logger {
    try {
      const logger = this.moduleRef.get<Logger>(WINSTON_MODULE_PROVIDER, {
        strict: false,
      });

      if (logger && typeof logger === 'object' && 'info' in logger) {
        return logger as Logger;
      }
    } catch {
      // fall through to console logger if Winston is not ready yet
    }

    return console as unknown as Logger;
  }

  setContext(context: string) {
    this.context = context;
  }

  log(message: any, context?: string) {
    const ctx = context || this.context || "Application";

    this.winstonLogger.info(message, {
      context: ctx,
    });
  }

  error(message: string, trace?: string | Error, context?: string) {
    const ctx = context || this.context || "Application";

    if (trace instanceof Error) {
      this.winstonLogger.error(message, {
        context: ctx,
        error: trace.message,
        stack: trace.stack,
        errorDetails: {
          name: trace.name,
          message: trace.message,
          stack: trace.stack,
        },
      });
    }
    else{
this.winstonLogger.error(message, {
        context: ctx,
        error: trace,
      });   

    }
  }
  warn(message: string, context?: string) {
    const ctx = context || this.context || "Application";

    this.winstonLogger.warn(message, {
      context: ctx,
    });
  }
  debug(message: string, context?: string) {
    const ctx = context || this.context || "Application";

    this.winstonLogger.debug(message, {
      context: ctx,
    });
  }
 verbose(message: string, context?: string) {
    const ctx = context || this.context || "Application";

    this.winstonLogger.verbose(message, {
      context: ctx,
    });
  }
  logWithMetadata(message: string, metadata: Record<string, any>, context?: string) {
    const ctx = context || this.context || "Application";   
     this.winstonLogger.info(message, {
      context: ctx,
    
    });
}
errorWithMetaData(
  message: string,
  error: Error,
  metadata: Record<string, unknown>,
  context?: string
) {
  const ctx = context || this.context || 'Application';
  this.winstonLogger.error(message, {
    context: ctx,
    error: {
      name: error.name,
      message: error.message
    },
    ...metadata
  });
}
}