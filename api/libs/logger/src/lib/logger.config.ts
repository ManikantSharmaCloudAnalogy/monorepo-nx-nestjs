import winston from 'winston';
import 'winston-daily-rotate-file';
import  {utilities } from 'nest-winston'
const tsFormat = ():string => {
  const now = new Date();
  const isOffset = 5.5 * 60 * 60 * 1000; // 5.5 hours in milliseconds
  const istTime=new Date(now.getTime() + isOffset);
  const months=["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
 const day=String(istTime.getDate()).padStart(2, '0');
 const month=months[istTime.getMonth()];
 const year=istTime.getFullYear();
 const hours=String(istTime.getHours()).padStart(2, '0');
 const minutes=String(istTime.getMinutes()).padStart(2, '0');
 const seconds=String(istTime.getSeconds()).padStart(2, '0');
 return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;   
}


const productionFormat = winston.format.printf(
  ({ level, message, timestamp, context, stack, error, trace, ...metadata }) => {
    const logObject: any = {
      '@timestamp': timestamp,
    level,
    message,
    context:context || 'Application',
    };
    if (error) logObject.error = error;
    if (stack) logObject.stack = stack;
    if (trace) logObject.trace = trace;
    if (Object.keys(metadata).length > 0) logObject.metadata = metadata;
    return JSON.stringify(logObject);
  }
);
const consoleTransport = new winston.transports.Console({
  level: process.env['NODE_ENV'] === 'production' ? 'info' : 'debug',
  format: winston.format.combine(
    winston.format.colorize(),
    utilities.format.nestLike('Poster Parlor', { prettyPrint: true })
  ),
});

const isVercel = Boolean(process.env.VERCEL);

const fileInfoTransport = isVercel
  ? undefined
  : new winston.transports.DailyRotateFile({
      dirname: 'logs',
      filename: 'PosterParlor-info-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      zippedArchive: true,
      maxSize: '20m',
      maxFiles: '14d',
      format: winston.format.combine(
        winston.format.timestamp({format: tsFormat}),
        winston.format.json(),
        productionFormat
      ),
    });

const fileErrorTransport = isVercel
  ? undefined
  : new winston.transports.DailyRotateFile({
      dirname: 'logs',
      filename: 'PosterParlor-error-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      zippedArchive: true,
      maxSize: '20m',
      maxFiles: '14d',
      level: 'error',
      format:winston.format.combine(
        winston.format.timestamp({format: tsFormat}),
        winston.format.json(),
        productionFormat
      ),
    });

export const loggerConfig = {
  format: winston.format.combine(
    winston.format.timestamp({format: tsFormat}),
    winston.format.errors({ stack: true }),
),
  transports: [
    consoleTransport,
    ...(fileInfoTransport ? [fileInfoTransport] : []),
    ...(fileErrorTransport ? [fileErrorTransport] : []),
  ],
  exceptionHandlers: fileErrorTransport ? [fileErrorTransport] : [consoleTransport],
  rejectionHandlers: fileErrorTransport ? [fileErrorTransport] : [consoleTransport],
};