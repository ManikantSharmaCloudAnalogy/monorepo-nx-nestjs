import { Controller, Get } from "@nestjs/common";
import { DatabseHealthService } from "./database.service";
import { Public } from "@poster-parlor-api/auth";
@Controller('db-health')
export class DatabaseController{
constructor(private readonly databaseHealthservice:DatabseHealthService){}

@Get()
@Public()
async healthCheck(){
   const res= await this.databaseHealthservice.checkHealth();
   return res;
}
}