import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getData(): { message: string } {
throw new Error('for testing only ')
   // return { message: 'Hello API' };
  }
}
