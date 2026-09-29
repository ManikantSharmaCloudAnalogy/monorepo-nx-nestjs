import { Logger } from "@nestjs/common";
import { Connection } from "mongoose";
import { monitoringMongoDbConnection } from "./database.monitoring";

export function setUpMongoDbConnection(connection:Connection, dbName:string, isProduction:boolean) {
    const logger= new Logger('MongoConnection');
    connection.on('connected', () => {
        logger.log(`MongoDB connected to  ${dbName}`);
    });
      connection.on('disconnected', () => {
        logger.log(`MongoDB disconnected from  ${dbName}`);
    });
      connection.on('reconnect', () => {
        logger.log(`MongoDB is  reconnected to  ${dbName}`);
    });
        connection.on('error', (err) => {
        logger.error(`MongoDB connection  error: ${err.message}`);
    });
       connection.on('close', (err) => {
        logger.error(`MongoDB connection closed `);
    });
    if(isProduction){
        monitoringMongoDbConnection(connection,logger);
    }
    return connection;
}