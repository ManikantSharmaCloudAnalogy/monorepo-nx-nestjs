import { Controller, Get } from '@nestjs/common';
import { Auth, Public } from '@poster-parlor-api/auth';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @Public()
  getData() {
    return this.appService.getData();
  }
}
