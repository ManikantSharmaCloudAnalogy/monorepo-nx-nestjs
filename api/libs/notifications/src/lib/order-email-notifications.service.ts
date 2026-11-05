import { Injectable, Logger } from '@nestjs/common';
import { isEmail } from 'class-validator';
import { createHash } from 'node:crypto';
import { AppConfigService } from '@poster-parlor-api/config';
import type {
  OrderDocument,
  OrderTrackingEvent,
} from '@poster-parlor-api/models';
import { EmailOutboxService } from './email-outbox.service';

export interface OrderChangeNotification {
  operationType: 'insert' | 'update' | 'replace';
  order: OrderDocument;
  updatedFields?: Record<string, unknown>;
}

@Injectable()
export class OrderEmailNotificationsService {
  private readonly logger = new Logger(OrderEmailNotificationsService.name);

  constructor(
    private readonly emailOutbox: EmailOutboxService,
    private readonly config: AppConfigService,
  ) {}

  async orderPlaced(order: OrderDocument): Promise<void> {
    const orderId = this.orderId(order);
    await this.enqueueCustomer(
      order,
      'placed',
      'We received your order',
      [
        `Hi ${this.customerName(order)},`,
        '',
        `We received order ${orderId}.`,
        `Status: ${order.status}`,
        `Payment method: ${order.paymentDetails.method}`,
        `Total: ${this.formatAmount(order.totalPrice, order.paymentDetails.currency)}`,
        '',
        'We will email you when your order status changes.',
      ].join('\n'),
    );
    await this.enqueueAdmin(
      order,
      'placed',
      `New order received (${orderId})`,
      `A new order was placed.\nOrder: ${orderId}\nTotal: ${this.formatAmount(
        order.totalPrice,
        order.paymentDetails.currency,
      )}\nPayment method: ${order.paymentDetails.method}`,
    );
  }

  async orderAccepted(order: OrderDocument): Promise<void> {
    await this.enqueueCustomer(
      order,
      'accepted',
      'Your order is being prepared',
      [
        `Hi ${this.customerName(order)},`,
        '',
        `Order ${this.orderId(order)} has been accepted and is being prepared.`,
        'We will email you again when it ships.',
      ].join('\n'),
    );
  }

  async ensureOrderPlaced(order: OrderDocument): Promise<void> {
    await this.orderPlaced(order);
  }

  async processOrderChange(change: OrderChangeNotification): Promise<void> {
    const { operationType, updatedFields = {} } = change;
    const order = this.orderStateAtChange(change.order, updatedFields);
    if (operationType === 'insert') {
      await this.orderPlaced(order);
      return;
    }

    const returnRequest = order.returnRequest;
    const returnRequestChanged =
      Object.prototype.hasOwnProperty.call(updatedFields, 'returnRequest') ||
      Object.prototype.hasOwnProperty.call(
        updatedFields,
        'returnRequest.status',
      );
    const itemsReceivedAtChanged = Object.prototype.hasOwnProperty.call(
      updatedFields,
      'returnRequest.itemsReceivedAt',
    );
    const statusChanged = Object.prototype.hasOwnProperty.call(
      updatedFields,
      'status',
    );

    if (statusChanged) {
      switch (order.status) {
        case 'PROCESSING':
          if (
            returnRequest?.type === 'EXCHANGE' &&
            returnRequest.status === 'EXCHANGED'
          ) {
            await this.exchangeCompleted(order);
          } else {
            await this.orderAccepted(order);
          }
          break;
        case 'SHIPPED':
          await this.orderShipped(order);
          break;
        case 'DELIVERED':
          await this.orderDelivered(order);
          break;
        case 'CANCELLED':
          await this.orderCancelled(order);
          break;
      }
    }

    if (
      returnRequestChanged &&
      returnRequest?.status === 'REQUESTED'
    ) {
      await this.returnRequested(order);
    } else if (
      returnRequestChanged &&
      returnRequest?.status === 'APPROVED' &&
      (Object.prototype.hasOwnProperty.call(
        updatedFields,
        'returnRequest.approvedAt',
      ) ||
        (typeof updatedFields['returnRequest'] === 'object' &&
          updatedFields['returnRequest'] !== null))
    ) {
      await this.returnApproved(order);
    } else if (
      returnRequestChanged &&
      returnRequest?.status === 'REJECTED'
    ) {
      await this.returnRejected(order);
    } else if (
      itemsReceivedAtChanged &&
      returnRequest?.itemsReceivedAt
    ) {
      await this.returnReceived(order);
    } else if (
      returnRequestChanged &&
      returnRequest?.status === 'REFUNDED'
    ) {
      await this.returnRefundCompleted(order);
    }

    if (
      Object.prototype.hasOwnProperty.call(updatedFields, 'refundStatus') &&
      ['CANCELLED', 'CANCELLED_REFUNDED'].includes(String(order.status))
    ) {
      if (order.refundStatus === 'REFUNDED') {
        await this.cancellationRefundCompleted(order);
      } else if (order.refundStatus === 'FAILED') {
        await this.cancellationRefundFailed(order);
      }
    }

    if (
      Object.prototype.hasOwnProperty.call(updatedFields, 'refundStatus') &&
      order.refundStatus === 'FAILED' &&
      order.status === 'RETURN_REQUESTED' &&
      returnRequest?.itemsReceivedAt
    ) {
      await this.returnRefundFailed(order);
    }

    if (
      Object.prototype.hasOwnProperty.call(updatedFields, 'isPaid') &&
      order.isPaid &&
      order.paymentDetails.method === 'COD' &&
      !statusChanged
    ) {
      await this.codPaymentReceived(order);
    }

    if (
      order.status === 'SHIPPED' &&
      this.hasTrackingEventChange(updatedFields)
    ) {
      const event = this.changedTrackingEvent(order, updatedFields);
      if (
        event?.type === 'UPDATE' &&
        /\bout\s+(?:for|of)\s+delivery\b/i.test(event.message)
      ) {
        await this.orderOutForDelivery(order, event);
      }
    }
  }

  async orderShipped(order: OrderDocument): Promise<void> {
    const latestStatusEvent = [...(order.trackingEvents ?? [])]
      .reverse()
      .find((event) => event.status === order.status);
    const trackingDetails = [
      order.trackingNumber ? `Tracking number: ${order.trackingNumber}` : '',
      latestStatusEvent?.location
        ? `Shipment location: ${latestStatusEvent.location}`
        : '',
    ].filter(Boolean);

    await this.enqueueCustomer(
      order,
      'shipped',
      'Your order has shipped',
      [
        `Hi ${this.customerName(order)},`,
        '',
        `Order ${this.orderId(order)} has shipped.`,
        ...trackingDetails,
      ].join('\n'),
    );
  }

  async orderOutForDelivery(
    order: OrderDocument,
    event: OrderTrackingEvent,
  ): Promise<void> {
    const eventIdentity = createHash('sha256')
      .update(
        JSON.stringify([
          this.orderId(order),
          new Date(event.timestamp).getTime(),
          event.message,
          event.location ?? '',
        ]),
      )
      .digest('hex')
      .slice(0, 32);

    await this.enqueueCustomer(
      order,
      `out-for-delivery-${eventIdentity}`,
      'Your order is out for delivery',
      [
        `Hi ${this.customerName(order)},`,
        '',
        `Order ${this.orderId(order)} is out for delivery.`,
        `Tracking update: ${event.message}`,
        ...(event.location ? [`Current location: ${event.location}`] : []),
        '',
        'Visit My Orders in the app and select Track Order to view the tracking details and map (when location coordinates are available).',
      ].join('\n'),
    );
  }

  async orderDelivered(order: OrderDocument): Promise<void> {
    await this.enqueueCustomer(
      order,
      'delivered',
      'Your order has been delivered',
      [
        `Hi ${this.customerName(order)},`,
        '',
        `Order ${this.orderId(order)} has been marked as delivered.`,
        `Payment status: ${order.isPaid ? 'Paid' : 'Not paid'}.`,
      ].join('\n'),
    );
  }

  async orderCancelled(order: OrderDocument): Promise<void> {
    await this.enqueueCustomer(
      order,
      'cancelled',
      'Your order has been cancelled',
      [
        `Hi ${this.customerName(order)},`,
        '',
        `Order ${this.orderId(order)} has been cancelled.`,
        order.refundStatus === 'REFUNDED'
          ? `Refund status: Refunded (${this.formatAmount(
              order.totalPrice,
              order.paymentDetails.currency,
            )}).`
          : order.isPaid
            ? 'A refund is not confirmed yet. We will update you when its status is confirmed.'
            : 'No payment refund is due for this order.',
      ].join('\n'),
    );
  }

  async cancellationRefundCompleted(order: OrderDocument): Promise<void> {
    await this.enqueueCustomer(
      order,
      'cancellation-refund-completed',
      'Your order refund is complete',
      [
        `Hi ${this.customerName(order)},`,
        '',
        `The refund for cancelled order ${this.orderId(order)} is complete.`,
        `Refund amount: ${this.formatAmount(
          order.totalPrice,
          order.paymentDetails.currency,
        )}.`,
        order.refundId ? `Refund reference: ${order.refundId}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }

  async returnRequested(order: OrderDocument): Promise<void> {
    const type = order.returnRequest?.type ?? 'RETURN';
    const event = this.returnEventKey(order, 'return-requested');
    await this.enqueueCustomer(
      order,
      event,
      `${type === 'EXCHANGE' ? 'Exchange' : 'Return'} request received`,
      [
        `Hi ${this.customerName(order)},`,
        '',
        `We received your ${type.toLowerCase()} request for order ${this.orderId(order)}.`,
        'Our team will review it and email you with an update.',
      ].join('\n'),
    );
    await this.enqueueAdmin(
      order,
      event,
      `New ${type.toLowerCase()} request (${this.orderId(order)})`,
      `A customer submitted a ${type.toLowerCase()} request.\nOrder: ${this.orderId(order)}\nRequest status: ${order.returnRequest?.status ?? 'unknown'}`,
    );
  }

  async returnApproved(order: OrderDocument): Promise<void> {
    const type = order.returnRequest?.type === 'EXCHANGE' ? 'exchange' : 'return';
    await this.enqueueCustomer(
      order,
      this.returnEventKey(order, 'return-approved'),
      `Your ${type} request was approved`,
      `Hi ${this.customerName(order)},\n\nYour ${type} request for order ${this.orderId(order)} was approved. We will update you as it is processed.`,
    );
  }

  async returnRejected(order: OrderDocument): Promise<void> {
    await this.enqueueCustomer(
      order,
      this.returnEventKey(order, 'return-rejected'),
      'Your return or exchange request was not approved',
      [
        `Hi ${this.customerName(order)},`,
        '',
        `Your request for order ${this.orderId(order)} was not approved.`,
        `Reason: ${order.returnRequest?.resolutionMessage ?? 'Please contact customer support for details.'}`,
      ].join('\n'),
    );
  }

  async returnReceived(order: OrderDocument): Promise<void> {
    await this.enqueueCustomer(
      order,
      this.returnEventKey(order, 'return-received'),
      'Your returned items were received',
      [
        `Hi ${this.customerName(order)},`,
        '',
        `We received the returned items for order ${this.orderId(order)}.`,
        order.refundStatus === 'MANUAL_PENDING'
          ? 'Your refund is pending manual processing.'
          : 'Your refund is being processed. We will notify you when its status is confirmed.',
      ].join('\n'),
    );
  }

  async returnRefundCompleted(order: OrderDocument): Promise<void> {
    await this.enqueueCustomer(
      order,
      this.returnEventKey(order, 'return-refund-completed'),
      'Your return refund is complete',
      [
        `Hi ${this.customerName(order)},`,
        '',
        `The refund for returned order ${this.orderId(order)} is complete.`,
        `Refund amount: ${this.formatAmount(
          order.totalPrice,
          order.paymentDetails.currency,
        )}.`,
        order.refundId ? `Refund reference: ${order.refundId}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }

  async exchangeCompleted(order: OrderDocument): Promise<void> {
    await this.enqueueCustomer(
      order,
      this.returnEventKey(order, 'exchange-completed'),
      'Your exchange has been processed',
      `Hi ${this.customerName(order)},\n\nYour exchange for order ${this.orderId(order)} has been processed. The replacement order is now being prepared.`,
    );
  }

  async codPaymentReceived(order: OrderDocument): Promise<void> {
    await this.enqueueCustomer(
      order,
      'cod-payment-received',
      'Cash-on-delivery payment received',
      [
        `Hi ${this.customerName(order)},`,
        '',
        `We recorded your cash-on-delivery payment for order ${this.orderId(order)}.`,
        `Amount: ${this.formatAmount(
          order.totalPrice,
          order.paymentDetails.currency,
        )}.`,
      ].join('\n'),
    );
  }

  async cancellationRefundFailed(order: OrderDocument): Promise<void> {
    await this.enqueueCustomer(
      order,
      'cancellation-refund-failed',
      'We could not confirm your order refund',
      `Hi ${this.customerName(order)},\n\nWe could not confirm the refund for cancelled order ${this.orderId(order)}. Our team will review it. Please contact support if you need help.`,
    );
  }

  async returnRefundFailed(order: OrderDocument): Promise<void> {
    await this.enqueueCustomer(
      order,
      this.returnEventKey(order, 'return-refund-failed'),
      'We could not confirm your return refund',
      `Hi ${this.customerName(order)},\n\nWe could not confirm the refund for returned order ${this.orderId(order)}. Our team will review it. Please contact support if you need help.`,
    );
  }

  private async enqueueCustomer(
    order: OrderDocument,
    event: string,
    subject: string,
    text: string,
  ): Promise<void> {
    const recipient = order.customer?.email?.trim();
    if (!recipient || !isEmail(recipient)) {
      this.logger.warn(
        `Skipping ${event} email for order ${this.orderId(order)} because the saved customer email is missing or invalid`,
      );
      return;
    }

    await this.enqueue({
      eventKey: `order:${this.orderId(order)}:${event}:customer`,
      to: recipient,
      subject,
      text,
    });
  }

  private async enqueueAdmin(
    order: OrderDocument,
    event: string,
    subject: string,
    text: string,
  ): Promise<void> {
    const recipient = this.config.smtpConfig.adminEmail?.trim();
    if (!recipient) {
      return;
    }
    if (!isEmail(recipient)) {
      this.logger.warn(
        `Skipping ${event} admin email for order ${this.orderId(order)} because SMTP_ADMIN_EMAIL is invalid`,
      );
      return;
    }

    await this.enqueue({
      eventKey: `order:${this.orderId(order)}:${event}:admin`,
      to: recipient,
      subject,
      text,
    });
  }

  private async enqueue(input: {
    eventKey: string;
    to: string;
    subject: string;
    text: string;
  }): Promise<void> {
    try {
      await this.emailOutbox.enqueue({
        ...input,
        html: input.text
          .split(/\r?\n/)
          .map((line) => this.escapeHtml(line))
          .join('<br>\n'),
      });
    } catch (error) {
      this.logger.error(
        `Could not queue ${input.eventKey}; the existing order operation was not affected (${this.errorName(error)})`,
      );
      throw error;
    }
  }

  private errorName(error: unknown): string {
    return error instanceof Error ? error.name : 'UnknownError';
  }

  private orderStateAtChange(
    order: OrderDocument,
    updatedFields: Record<string, unknown>,
  ): OrderDocument {
    const snapshot = { ...order };
    if (typeof updatedFields['status'] === 'string') {
      snapshot.status = updatedFields['status'] as OrderDocument['status'];
    }
    if (typeof updatedFields['refundStatus'] === 'string') {
      snapshot.refundStatus =
        updatedFields['refundStatus'] as OrderDocument['refundStatus'];
    }
    if (typeof updatedFields['isPaid'] === 'boolean') {
      snapshot.isPaid = updatedFields['isPaid'];
    }

    const changedRequest = updatedFields['returnRequest'];
    if (typeof changedRequest === 'object' && changedRequest !== null) {
      snapshot.returnRequest = changedRequest as OrderDocument['returnRequest'];
    } else if (
      typeof updatedFields['returnRequest.status'] === 'string' &&
      order.returnRequest
    ) {
      snapshot.returnRequest = {
        ...order.returnRequest,
        status: updatedFields[
          'returnRequest.status'
        ] as NonNullable<OrderDocument['returnRequest']>['status'],
      };
    }
    if (
      typeof updatedFields['returnRequest.itemsReceivedAt'] === 'string' ||
      updatedFields['returnRequest.itemsReceivedAt'] instanceof Date
    ) {
      if (snapshot.returnRequest) {
        snapshot.returnRequest = {
          ...snapshot.returnRequest,
          itemsReceivedAt: new Date(
            updatedFields['returnRequest.itemsReceivedAt'] as string | Date,
          ),
        };
      }
    }
    return snapshot as OrderDocument;
  }

  private hasTrackingEventChange(
    updatedFields: Record<string, unknown>,
  ): boolean {
    return Object.keys(updatedFields).some(
      (field) =>
        field === 'trackingEvents' || field.startsWith('trackingEvents.'),
    );
  }

  private changedTrackingEvent(
    order: OrderDocument,
    updatedFields: Record<string, unknown>,
  ): OrderTrackingEvent | undefined {
    const trackingEvents = order.trackingEvents ?? [];
    const changedIndexes = Object.keys(updatedFields)
      .map((field) => /^trackingEvents\.(\d+)(?:\.|$)/.exec(field)?.[1])
      .filter((index): index is string => index !== undefined)
      .map(Number)
      .sort((left, right) => right - left);

    for (const index of changedIndexes) {
      const changedEvent = updatedFields[`trackingEvents.${index}`];
      if (this.isTrackingEvent(changedEvent)) {
        return changedEvent;
      }
      if (trackingEvents[index]) {
        return trackingEvents[index];
      }
    }

    const changedEvents = updatedFields['trackingEvents'];
    if (Array.isArray(changedEvents)) {
      const lastEvent = changedEvents[changedEvents.length - 1];
      return this.isTrackingEvent(lastEvent) ? lastEvent : undefined;
    }
    if (this.isTrackingEvent(changedEvents)) {
      return changedEvents;
    }
    return undefined;
  }

  private isTrackingEvent(value: unknown): value is OrderTrackingEvent {
    return (
      typeof value === 'object' &&
      value !== null &&
      'message' in value &&
      typeof value.message === 'string' &&
      'type' in value &&
      value.type === 'UPDATE'
    );
  }

  private escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (character) => {
      switch (character) {
        case '&':
          return '&amp;';
        case '<':
          return '&lt;';
        case '>':
          return '&gt;';
        case '"':
          return '&quot;';
        default:
          return '&#39;';
      }
    });
  }

  private orderId(order: OrderDocument): string {
    return String(order._id);
  }

  private customerName(order: OrderDocument): string {
    return order.customer?.name?.trim() || 'customer';
  }

  private returnEventKey(order: OrderDocument, event: string): string {
    const requestedAt = order.returnRequest?.requestedAt;
    const caseId =
      requestedAt && Number.isFinite(new Date(requestedAt).getTime())
        ? new Date(requestedAt).getTime()
        : 'unknown';
    return `${event}-${caseId}`;
  }

  private formatAmount(amount: number, currency: string): string {
    return `${currency || 'INR'} ${Number.isFinite(amount) ? amount.toFixed(2) : 'unavailable'}`;
  }
}
