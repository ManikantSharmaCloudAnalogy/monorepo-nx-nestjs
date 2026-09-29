import { Controller, Get } from "@nestjs/common";
import { DatabseHealthService } from "./database.service";

@Controller('db-health')
export class DatabaseController{
constructor(private readonly databaseHealthservice:DatabseHealthService){}
@Get()
async healthCheck(){
   const res= await this.databaseHealthservice.checkHealth();
   return res;
}
}