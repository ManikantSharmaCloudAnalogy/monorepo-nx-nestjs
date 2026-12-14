import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  NotificationOutbox,
  NotificationOutboxSchema,
  Order,
  OrderSchema,
} from '@poster-parlor-api/models';
import { EmailOutboxService } from './email-outbox.service';
import { OrderChangeStreamWorker } from './order-change-stream.worker';
import { OrderEmailNotificationsService } from './order-email-notifications.service';
import { SmtpEmailWorker } from './smtp-email.worker';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: NotificationOutbox.name, schema: NotificationOutboxSchema },
      { name: Order.name, schema: OrderSchema },
    ]),
  ],
  providers: [
    EmailOutboxService,
    OrderEmailNotificationsService,
    OrderChangeStreamWorker,
    SmtpEmailWorker,
  ],
  exports: [
    EmailOutboxService,
    OrderEmailNotificationsService,
    SmtpEmailWorker,
  ],
})
export class NotificationsModule {}
