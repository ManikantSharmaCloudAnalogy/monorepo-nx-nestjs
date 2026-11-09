import { Logger } from "@nestjs/common";
import { AppConfigService } from "@poster-parlor-api/config";

export function buildMongoConfig(config: AppConfigService) {
const logger = new Logger('DatabaseConfig');
const dburl=config.dbConfig.dburl;
const dbname=config.dbConfig.dbname;
if(!dburl){
  throw new Error('DB URL is missing');
}
if(!dbname){
  throw new Error('DB Name is missing');
}
const isProduction=config.isProduction;
const poolSize=config.dbConfig.poolsize;
const minPoolSize= Math.floor(poolSize*0.2);
const [baseUri, ...queryParts] = dburl.split('?');
const query = new URLSearchParams(queryParts.join('?'));
query.set('retryWrites', 'true');
logger.log(`/VVV.*:*@/, //***:***@`);
 return {
  uri: `${baseUri}?${query.toString()}`,
  dbName: dbname,
  serverSelectionTimeoutMS: isProduction ? 30000 : 5000,
  socketTimeoutMS: 45000,
  connectTimeoutMS: 10000,
    maxPoolSize: poolSize,
    minPoolSize: minPoolSize,
    retryAttempts: 5,
    retryDelay: 2000,
    autoIndex: !isProduction,
    autoCreate: !isProduction,
    tls: isProduction || dburl.startsWith('mongodb+srv://'),
    tlsAllowInvalidCertificates: false,
    readPreference: 'primaryPreferred' as const,
    retryWrites: true,
    w: 'majority' as const,
    journal: true,
    compressors: 'zlib',
    zlibCompressionLevel: 6 as const,
};
}