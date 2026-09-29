import { Logger } from "@nestjs/common";
import { Connection } from "mongoose";

export function monitoringMongoDbConnection(connection:Connection,logger:Logger){
const queryTime= new Map<string,number>();
connection.on('commandStarted', (event) => {
   if(['find','aggregate','insert','update','delete'].includes(event.commandName)){
 queryTime.set(event.requestId.toString(),Date.now());
   }
});
connection.on('commandSucceeded', (event) => {
  const req=event.requestId.toString();
  const start= queryTime.get(req);
  if(start){
    const duration=Date.now()-start;
    logger.log(`MongoDB command ${event.commandName} succeeded in ${duration}ms`);
    queryTime.delete(req);
    if(duration>1000){
      logger.warn(`slow query detected: ${event.commandName} took ${duration}ms`);
    }
  }

})

connection.on('commandFailed', (event) => {
  queryTime.delete(event.requestId.toString());
  logger.error(`Query Failed: ${event.commandName} | Error: ${event.failure}`);
});

}