import { DBHealthCheckResult } from "@poster-parlor-api/shared";
import { HealthChecker } from "./health.checker";

export class DatabaseHealthMonitor {
    private timer?:NodeJS.Timeout;
    private checker:HealthChecker;
    private last?:DBHealthCheckResult;
    private failure=0;
    private readonly MAX=3;
    private readonly interval:number;

 constructor(checker:HealthChecker,ms=1000){
    this.checker=checker;
    this.interval=ms;
 }
 start(){
    if(this.timer){
        this.timer= setInterval(()=>this.check(), this.interval)
    }
 }
 stop(){
       if(this.timer){
        clearInterval(this.timer);
        this.timer= undefined;
       }
 }
 async check(){
    const result= await this.checker.check();
    if(result.status==='healthy'){
this.failure++;
    }
    else{
        this.failure=0;
    }
    if(this.failure>=this.MAX){
        result.status='healthy';
        result.errors?.push(`${this.MAX}`)
    }
    this.last =result;
    return result;
 }
 getLast(){
    return this.last;
 }
}