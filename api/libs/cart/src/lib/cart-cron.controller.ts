import { Controller, Get, UseGuards } from '@nestjs/common';
import { Public } from '@poster-parlor-api/auth';
import { HttpResponse } from '@poster-parlor-api/utils';
import { SmtpEmailWorker } from '@poster-parlor-api/notifications';
import { CartAbandonedReminderWorker } from './cart-abandoned-reminder.worker';
import { CronSecretGuard } from './cron-secret.guard';

@Controller('internal/cron')
@Public()
@UseGuards(CronSecretGuard)
export class CartCronController {
  constructor(
    private readonly reminderWorker: CartAbandonedReminderWorker,
    private readonly smtpEmailWorker: SmtpEmailWorker,
  ) {}

  @Get('cart-reminders')
  async scanAbandonedCarts() {
    await this.reminderWorker.scanAbandonedCarts();
    return HttpResponse.success(
      { scanned: true },
      'Abandoned carts scanned',
    );
  }

  @Get('email-outbox')
  async processEmailOutbox() {
    await this.smtpEmailWorker.processNextEmail();
    return HttpResponse.success(
      { processed: true },
      'Email outbox checked',
    );
  }
}
