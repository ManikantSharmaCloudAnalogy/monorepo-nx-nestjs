jest.mock('@poster-parlor-api/config', () => ({
  AppConfigService: class AppConfigService {},
}));

jest.mock('./email-outbox.service', () => ({
  EmailOutboxService: class EmailOutboxService {},
}));

import { OrderEmailNotificationsService } from './order-email-notifications.service';
import { EmailOutboxService } from './email-outbox.service';
import { AppConfigService } from '@poster-parlor-api/config';
import { Logger } from '@nestjs/common';

describe('OrderEmailNotificationsService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const order = {
    _id: 'order-123',
    customer: { name: 'Customer', email: 'customer@example.com' },
    status: 'PENDING',
    paymentDetails: { method: 'COD', currency: 'INR' },
    totalPrice: 299,
    isPaid: false,
  };

  it('queues idempotent customer and configured admin order emails', async () => {
    const emailOutbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const service = new OrderEmailNotificationsService(
      emailOutbox as unknown as EmailOutboxService,
      {
        smtpConfig: { adminEmail: 'admin@example.com' },
      } as AppConfigService,
    );

    await service.orderPlaced(order as never);

    expect(emailOutbox.enqueue).toHaveBeenCalledTimes(2);
    expect(emailOutbox.enqueue).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        eventKey: 'order:order-123:placed:customer',
        to: 'customer@example.com',
        subject: 'We received your order',
        text: expect.stringContaining('INR 299.00'),
        html: expect.stringContaining('INR 299.00'),
      }),
    );
    expect(emailOutbox.enqueue).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        eventKey: 'order:order-123:placed:admin',
        to: 'admin@example.com',
      }),
    );
  });

  it('queues an accepted-order email with HTML-escaped customer content', async () => {
    const emailOutbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const service = new OrderEmailNotificationsService(
      emailOutbox as unknown as EmailOutboxService,
      { smtpConfig: {} } as AppConfigService,
    );

    await service.orderAccepted({
      ...order,
      customer: { ...order.customer, name: '<img src=x onerror=alert(1)>' },
    } as never);

    expect(emailOutbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'order:order-123:accepted:customer',
        subject: 'Your order is being prepared',
        text: expect.stringContaining('<img src=x onerror=alert(1)>'),
        html: expect.stringContaining(
          '&lt;img src=x onerror=alert(1)&gt;',
        ),
      }),
    );
  });

  it('reconciles an accepted status change with a stable event key', async () => {
    const emailOutbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const service = new OrderEmailNotificationsService(
      emailOutbox as unknown as EmailOutboxService,
      { smtpConfig: {} } as AppConfigService,
    );

    await service.processOrderChange({
      operationType: 'update',
      order: { ...order, status: 'CANCELLED' } as never,
      updatedFields: { status: 'PROCESSING' },
    });

    expect(emailOutbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'order:order-123:accepted:customer',
        subject: 'Your order is being prepared',
      }),
    );
  });

  it.each([
    'Parcel is out for delivery',
    'Parcel is OUT FOR DELIVERY',
    'Parcel is out of delivery',
    'Parcel is OUT OF DELIVERY',
  ])('queues a tracking email for "%s" with tracking details and map guidance', async (message) => {
    const emailOutbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const service = new OrderEmailNotificationsService(
      emailOutbox as unknown as EmailOutboxService,
      { smtpConfig: {} } as AppConfigService,
    );
    const event = {
      type: 'UPDATE',
      status: 'SHIPPED',
      message,
      location: 'Jaipur',
      timestamp: new Date('2026-11-05T09:00:00.000Z'),
    };

    await service.processOrderChange({
      operationType: 'update',
      order: {
        ...order,
        status: 'SHIPPED',
        trackingEvents: [event],
      } as never,
      updatedFields: { 'trackingEvents.0': event },
    });

    expect(emailOutbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: expect.stringMatching(
          /^order:order-123:out-for-delivery-[a-f0-9]{32}:customer$/,
        ),
        to: 'customer@example.com',
        subject: 'Your order is out for delivery',
        text: expect.stringContaining(`Tracking update: ${message}`),
        html: expect.stringContaining('Current location: Jaipur'),
      }),
    );
    expect(emailOutbox.enqueue.mock.calls[0][0].text).toContain(
      'select Track Order to view the tracking details and map',
    );
  });

  it('does not send a tracking email for unrelated tracking updates', async () => {
    const emailOutbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const service = new OrderEmailNotificationsService(
      emailOutbox as unknown as EmailOutboxService,
      { smtpConfig: {} } as AppConfigService,
    );
    const event = {
      type: 'UPDATE',
      status: 'SHIPPED',
      message: 'Parcel reached Jaipur hub',
      location: 'Jaipur',
      timestamp: new Date('2026-11-05T09:00:00.000Z'),
    };

    await service.processOrderChange({
      operationType: 'update',
      order: {
        ...order,
        status: 'SHIPPED',
        trackingEvents: [event],
      } as never,
      updatedFields: { 'trackingEvents.0': event },
    });

    expect(emailOutbox.enqueue).not.toHaveBeenCalled();
  });

  it('does not send an acceptance message for an exchange completion', async () => {
    const emailOutbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const service = new OrderEmailNotificationsService(
      emailOutbox as unknown as EmailOutboxService,
      { smtpConfig: {} } as AppConfigService,
    );

    await service.processOrderChange({
      operationType: 'update',
      order: {
        ...order,
        status: 'PROCESSING',
        returnRequest: {
          type: 'EXCHANGE',
          status: 'EXCHANGED',
          requestedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      } as never,
      updatedFields: {
        status: 'PROCESSING',
        'returnRequest.status': 'EXCHANGED',
      },
    });

    expect(emailOutbox.enqueue).toHaveBeenCalledTimes(1);
    expect(emailOutbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'order:order-123:exchange-completed-1767225600000:customer',
        subject: 'Your exchange has been processed',
      }),
    );
  });

  it('queues return receipt only after the successful restock marker is saved', async () => {
    const emailOutbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const service = new OrderEmailNotificationsService(
      emailOutbox as unknown as EmailOutboxService,
      { smtpConfig: {} } as AppConfigService,
    );
    const returnOrder = {
      ...order,
      status: 'RETURN_REQUESTED',
      returnRequest: {
        type: 'RETURN',
        status: 'REFUNDING',
        requestedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    };

    await service.processOrderChange({
      operationType: 'update',
      order: returnOrder as never,
      updatedFields: { 'returnRequest.status': 'REFUNDING' },
    });
    expect(emailOutbox.enqueue).not.toHaveBeenCalled();

    await service.processOrderChange({
      operationType: 'update',
      order: {
        ...returnOrder,
        returnRequest: {
          ...returnOrder.returnRequest,
          itemsReceivedAt: new Date('2026-01-02T00:00:00.000Z'),
        },
      } as never,
      updatedFields: {
        'returnRequest.itemsReceivedAt': new Date('2026-01-02T00:00:00.000Z'),
      },
    });

    expect(emailOutbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'order:order-123:return-received-1767225600000:customer',
        subject: 'Your returned items were received',
      }),
    );
  });

  it('skips an invalid saved customer address without throwing', async () => {
    const emailOutbox = { enqueue: jest.fn() };
    const service = new OrderEmailNotificationsService(
      emailOutbox as unknown as EmailOutboxService,
      { smtpConfig: {} } as AppConfigService,
    );

    await expect(
      service.orderShipped({
        ...order,
        customer: { ...order.customer, email: 'invalid' },
      } as never),
    ).resolves.toBeUndefined();
    expect(emailOutbox.enqueue).not.toHaveBeenCalled();
  });

  it('does not send an admin alert to an invalid configured address', async () => {
    const emailOutbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const service = new OrderEmailNotificationsService(
      emailOutbox as unknown as EmailOutboxService,
      {
        smtpConfig: { adminEmail: 'not-an-email' },
      } as AppConfigService,
    );

    await service.orderPlaced(order as never);

    expect(emailOutbox.enqueue).toHaveBeenCalledTimes(1);
    expect(emailOutbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'customer@example.com' }),
    );
  });

  it('does not throw when the outbox cannot persist a notification', async () => {
    const emailOutbox = {
      enqueue: jest.fn().mockRejectedValue(new Error('database unavailable')),
    };
    const service = new OrderEmailNotificationsService(
      emailOutbox as unknown as EmailOutboxService,
      { smtpConfig: {} } as AppConfigService,
    );

    await expect(service.orderDelivered(order as never)).rejects.toThrow(
      'database unavailable',
    );
    expect(emailOutbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'order:order-123:delivered:customer',
      }),
    );
  });
});
