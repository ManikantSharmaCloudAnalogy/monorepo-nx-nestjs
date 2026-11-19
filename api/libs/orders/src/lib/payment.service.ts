import { BadRequestException, Injectable } from '@nestjs/common';
import { AppConfigService } from '@poster-parlor-api/config';
import {
  CreatePaymentOrderDto,
  PaymentVerificationResult,
  VerifyPaymentDto,
} from '@poster-parlor-api/shared';
import Razorpay from 'razorpay';
import type { Orders } from 'razorpay/dist/types/orders';
import { createHmac, timingSafeEqual } from 'node:crypto';
@Injectable()
export class PaymentService {
  private razorpay: Razorpay;
  constructor(private readonly config: AppConfigService) {
    this.razorpay = new Razorpay({
      key_id: config.paymentConfig.razorpayKeyId,
      key_secret: config.paymentConfig.razorpayKeySecret,
    });
  }
  getKeyId(): string {
    return this.config.paymentConfig.razorpayKeyId;
  }

  isTestMode(): boolean {
    return this.getKeyId().startsWith('rzp_test_');
  }

  async createOrder(dto: CreatePaymentOrderDto): Promise<Orders.RazorpayOrder> {
    try {
      const options = {
        amount: Math.round(dto.amount),
        currency: dto.currency,
        receipt: dto.receipt,
        notes: dto.notes || {},
      };
      const order = await this.razorpay.orders.create(options);
      return order;
    } catch (error) {
      throw new BadRequestException(
        'failed to create payment order. please try again ',
      );
    }
  }

  verifyPaymentSignature(dto: VerifyPaymentDto): PaymentVerificationResult {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = dto;
    const { razorpayKeySecret } = this.config.paymentConfig;
    const body = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expectedSignature = createHmac('sha256', razorpayKeySecret)
      .update(body.toString())
      .digest('hex');
    const isValid = expectedSignature === razorpay_signature;
    return {
      isValid,
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
    };
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    if (!rawBody?.length || !signature) {
      return false;
    }

    const expectedSignature = createHmac(
      'sha256',
      this.config.paymentConfig.razorpayWebhookSecret,
    )
      .update(rawBody)
      .digest();
    const providedSignature = Buffer.from(signature, 'hex');

    return (
      providedSignature.length === expectedSignature.length &&
      timingSafeEqual(providedSignature, expectedSignature)
    );
  }
  async getPaymentDetails(paymentId: string) {
    try {
      const payment = await this.razorpay.payments.fetch(paymentId);
      return payment;
    } catch (error) {
      throw new BadRequestException('failed to fetch payment details');
    }
  }

  async refundPayment(paymentId: string, amount: number) {
    try {
      return await this.razorpay.payments.refund(paymentId, {
        amount: Math.round(amount * 100),
      });
    } catch {
      throw new BadRequestException('Payment refund could not be processed');
    }
  }
}
