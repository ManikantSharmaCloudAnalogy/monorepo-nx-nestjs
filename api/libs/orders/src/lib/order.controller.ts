import {
    BadRequestException,
    Body,
    Controller,
    Delete,
    Get,
    Logger,
    Optional,
    Param,
    Patch,
    Post,
    Query,
    Headers,
    Req,
    UnauthorizedException,
} from '@nestjs/common';
import { Auth, AuthenticatedUser, CurrentUser, Public } from '@poster-parlor-api/auth';
import type { Request } from 'express';
import {
    CreateOrderDto,
    InitiatePaymentDto,
    OrderDocument,
    VerifyPaymentAndCreateOrderDto,
    CreateReturnRequestDto,
    ResolveReturnRequestDto,
    ReturnRequestDecision,
    ReturnRequestType,
    UpdateOrderTrackingDto,
    OrderMilestoneTrackingDto,
    MarkOrderDeliveredDto,
    CreateCouponDto,
    UpdateCouponDto,
    ValidateCouponDto,
    UserRole,
} from '@poster-parlor-api/models';
import { HttpResponse } from '@poster-parlor-api/utils';
import { OrderService } from './order.service';
import { PaymentService } from './payment.service';
import { CouponService } from './coupon.service';
import { Types } from 'mongoose';

const parseIndiaDateBoundary = (
    value: string,
    isEndDate: boolean,
): Date => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new BadRequestException('Dates must use YYYY-MM-DD format');
    }

    const calendarDate = new Date(`${value}T00:00:00.000Z`);
    if (
        Number.isNaN(calendarDate.getTime()) ||
        calendarDate.toISOString().slice(0, 10) !== value
    ) {
        throw new BadRequestException('Date range contains an invalid date');
    }

    const nextDayOffset = isEndDate ? 24 * 60 * 60 * 1000 : 0;
    const indiaOffset = 5 * 60 * 60 * 1000 + 30 * 60 * 1000;
    return new Date(calendarDate.getTime() + nextDayOffset - indiaOffset);
};

@Controller('orders')
export class OrderController {
    private readonly logger = new Logger(OrderController.name);

    constructor(
        private readonly orderService: OrderService,
        private readonly paymentService: PaymentService,
        @Optional() private readonly couponService?: CouponService,
    ) {}

    @Public()
    @Post('webhooks/razorpay')
    async handleRazorpayWebhook(
        @Req() request: Request & { rawBody?: Buffer },
        @Headers('x-razorpay-signature') signature?: string | string[],
    ) {
        const rawBody = request.rawBody;
        const webhookSignature = Array.isArray(signature) ? signature[0] : signature;

        if (
            !rawBody ||
            !webhookSignature ||
            !this.paymentService.verifyWebhookSignature(
                rawBody,
                webhookSignature,
            )
        ) {
            throw new UnauthorizedException(
                'Invalid Razorpay webhook signature',
            );
        }

        const payload = request.body as {
            event?: string;
            payload?: {
                payment?: {
                    entity?: {
                        id?: string;
                        order_id?: string;
                        status?: string;
                        amount?: number;
                        currency?: string;
                    };
                };
            };
        };
        const event = payload.event || 'unknown';
        const payment = payload.payload?.payment?.entity;

        let processed = false;
        let processingStatus: string | undefined;
        if (event === 'payment.captured') {
            if (
                !payment?.id ||
                !payment.order_id ||
                payment.status !== 'captured' ||
                typeof payment.amount !== 'number' ||
                !payment.currency
            ) {
                throw new BadRequestException(
                    'Razorpay captured payment payload is incomplete',
                );
            }
            const result = await this.orderService.processCapturedPayment({
                id: payment.id,
                order_id: payment.order_id,
                amount: Number(payment.amount),
                currency: payment.currency,
            });
            processingStatus = result.status;
            processed = result.status !== 'NO_CHECKOUT';
            if (result.status === 'NO_CHECKOUT') {
                this.logger.warn(
                    `No checkout found for captured Razorpay order ${payment.order_id}`,
                );
            } else if (result.status === 'RECOVERY_REQUIRED') {
                this.logger.error(
                    `Captured payment ${payment.id} requires manual recovery`,
                );
            }
        } else if (event === 'payment.failed') {
            if (!payment?.id || !payment.order_id) {
                throw new BadRequestException(
                    'Razorpay failed payment payload is incomplete',
                );
            }
            processed = await this.orderService.recordFailedPayment(
                payment.order_id,
                payment.id,
            );
        }

        this.logger.log(
            `Razorpay webhook received: event=${event} paymentId=${payment?.id || 'none'} status=${payment?.status || 'none'} processed=${processed}`,
        );

        return HttpResponse.success(
            { received: true, event, processed, processingStatus },
            'Razorpay webhook received',
        );
    }

    @Get('payment/key')
    @Auth()
    getPaymentKey() {
        const keyId = this.paymentService.getKeyId();
        return HttpResponse.success({ keyId }, 'Payment key fetched');
    }

    @Post('payment/initiate')
    @Auth()
    async initiatePayment(
        @Body() dto: InitiatePaymentDto,
        @CurrentUser() user: AuthenticatedUser,
    ) {
        const validatedPricing = await this.orderService.validateOrderItems(
            dto.items,
        );
        const couponQuote = dto.couponCode
            ? await this.orderService.getCouponPriceBreakdown(
                  dto.couponCode,
                  validatedPricing.subtotal,
                  dto.shippingAddress.state,
                  user.id,
              )
            : null;
        const priceBreakdown = couponQuote ?? this.orderService.getPriceBreakdown(
                  validatedPricing.subtotal,
                  dto.shippingAddress.state,
              );
        if (Math.abs(dto.totalPrice - priceBreakdown.totalPrice) > 0.01) {
            throw new BadRequestException('Order total does not match current pricing');
        }
        const amountInPaise = Math.round(priceBreakdown.totalPrice * 100);
        const shortUserId = user.id.slice(-8);
        const timestamp = Date.now().toString(36);
        const receipt = `ord_${shortUserId}_${timestamp}`;

        const razorpayOrder = await this.paymentService.createOrder({
            amount: amountInPaise,
            currency: 'INR',
            receipt,
            notes: {
                userId: user.id,
                itemCount: String(dto.items.length),
                subtotal: String(priceBreakdown.subtotal),
            },
        });

        await this.orderService.createPaymentCheckout({
            razorpayOrderId: razorpayOrder.id,
            userId: user.id,
            customer: {
                name: dto.customer.name,
                email: dto.customer.email,
                phone: dto.customer.phone ?? '',
            },
            items: validatedPricing.validatedItems,
            shippingAddress: dto.shippingAddress,
            shippingCost: priceBreakdown.shippingCost,
            taxAmount: priceBreakdown.taxAmount,
            totalPrice: priceBreakdown.totalPrice,
            ...(couponQuote
                ? {
                      couponId: new Types.ObjectId(couponQuote.couponId),
                      couponCode: couponQuote.couponCode,
                      discountAmount: couponQuote.discountAmount,
                  }
                : {}),
            notes: dto.notes,
        });

        return HttpResponse.success(
            {
                orderId: razorpayOrder.id,
                amount: razorpayOrder.amount,
                currency: razorpayOrder.currency,
                keyId: this.paymentService.getKeyId(),
            },
            'Payment order created',
        );
    }

    @Get('shipping/quote')
    @Auth()
    getShippingQuote(
        @Query('subtotal') subtotalValue?: string,
        @Query('state') state = '',
    ) {
        const subtotal = Number(subtotalValue);
        if (!Number.isFinite(subtotal) || subtotal < 0) {
            throw new BadRequestException('Subtotal must be a non-negative number');
        }
        return HttpResponse.success(
            this.orderService.getPriceBreakdown(subtotal, state),
            'Shipping quote calculated',
        );
    }

    @Post('coupons/validate')
    @Auth()
    async validateCoupon(
        @Body() dto: ValidateCouponDto,
        @CurrentUser() user: AuthenticatedUser,
    ) {
        const quote = await this.orderService.getCouponPriceBreakdown(
            dto.code,
            dto.subtotal,
            dto.state ?? '',
            user.id,
        );
        return HttpResponse.success(quote, 'Coupon applied');
    }

    @Get('coupons/available')
    @Auth()
    async getAvailableCoupons(
        @Query('subtotal') subtotalValue: string,
        @CurrentUser() user: AuthenticatedUser,
    ) {
        if (!this.couponService) {
            throw new Error('Coupon management is not configured');
        }
        const subtotal = Number(subtotalValue);
        if (!Number.isFinite(subtotal) || subtotal <= 0) {
            throw new BadRequestException('Order subtotal must be greater than zero');
        }
        return HttpResponse.success(
            await this.couponService.listAvailableCoupons(user.id, subtotal),
            'Available coupons fetched successfully',
        );
    }

    @Get('admin/coupons')
    @Auth(UserRole.ADMIN)
    async getCoupons() {
        if (!this.couponService) {
            throw new Error('Coupon management is not configured');
        }
        return HttpResponse.success(
            await this.couponService.listCoupons(),
            'Coupons fetched successfully',
        );
    }

    @Post('admin/coupons')
    @Auth(UserRole.ADMIN)
    async createCoupon(@Body() dto: CreateCouponDto) {
        if (!this.couponService) {
            throw new Error('Coupon management is not configured');
        }
        return HttpResponse.success(
            await this.couponService.createCoupon(dto),
            'Coupon created successfully',
        );
    }

    @Patch('admin/coupons/:id')
    @Auth(UserRole.ADMIN)
    async updateCoupon(
        @Param('id') id: string,
        @Body() dto: UpdateCouponDto,
    ) {
        if (!this.couponService) {
            throw new Error('Coupon management is not configured');
        }
        return HttpResponse.success(
            await this.couponService.updateCoupon(id, dto),
            'Coupon updated successfully',
        );
    }

    @Delete('admin/coupons/:id/permanent')
    @Auth(UserRole.ADMIN)
    async permanentlyDeleteCoupon(@Param('id') id: string) {
        if (!this.couponService) {
            throw new Error('Coupon management is not configured');
        }
        return HttpResponse.success(
            await this.couponService.permanentlyDeleteCoupon(id),
            'Coupon permanently deleted',
        );
    }

    @Delete('admin/coupons/:id')
    @Auth(UserRole.ADMIN)
    async deactivateCoupon(@Param('id') id: string) {
        if (!this.couponService) {
            throw new Error('Coupon management is not configured');
        }
        return HttpResponse.success(
            await this.couponService.deactivateCoupon(id),
            'Coupon deactivated successfully',
        );
    }

    @Post('payment/verify')
    @Auth()
    async verifyPaymentAndCreateOrder(
        @Body() dto: VerifyPaymentAndCreateOrderDto,
        @CurrentUser() user: AuthenticatedUser,
    ) {
        const verification = this.paymentService.verifyPaymentSignature({
            razorpay_order_id: dto.razorpay_order_id,
            razorpay_payment_id: dto.razorpay_payment_id,
            razorpay_signature: dto.razorpay_signature,
        });

        if (!verification.isValid) {
            throw new BadRequestException(
                'Payment verification failed. Please contact support.',
            );
        }

        const checkout = await this.orderService.getPaymentCheckout(
            dto.razorpay_order_id,
            user.id,
        );
        if (checkout) {
            const payment = await this.paymentService.getPaymentDetails(
                dto.razorpay_payment_id,
            );
            if (
                payment.order_id !== dto.razorpay_order_id ||
                payment.status !== 'captured' ||
                payment.currency !== 'INR'
            ) {
                throw new BadRequestException(
                    'Razorpay payment is not captured for this checkout',
                );
            }
            const result = await this.orderService.processCapturedPayment(
                {
                    id: payment.id,
                    order_id: payment.order_id,
                    amount: Number(payment.amount),
                    currency: payment.currency,
                },
                user.id,
            );
            if (result.status === 'ORDER_CREATED') {
                return HttpResponse.success(
                    result.order,
                    'Payment verified and order created',
                );
            }
            if (result.status === 'REFUNDED') {
                throw new BadRequestException(
                    `Order creation failed and payment ${payment.id} was refunded. Please try again.`,
                );
            }
            if (result.status === 'RECOVERY_REQUIRED') {
                throw new BadRequestException(
                    `Payment ${payment.id} requires support recovery. Please contact support and do not pay again.`,
                );
            }
            if (result.status === 'PROCESSING') {
                throw new BadRequestException(
                    `Payment ${payment.id} is still being processed. Retry confirmation; do not pay again.`,
                );
            }
        }

        const existingOrder = await this.orderService.findOrderByPaymentId(
            dto.razorpay_payment_id,
            user.id,
        );
        if (existingOrder) {
            await this.orderService.markPaymentCheckoutCompleted(
                dto.razorpay_order_id,
                dto.razorpay_payment_id,
                user.id,
            );
            await this.orderService.ensureOrderPlacedNotification(existingOrder);
            return HttpResponse.success(
                existingOrder,
                'Payment was already processed for this order',
            );
        }

        const orderData: CreateOrderDto = {
            userId: user.id,
            customer: dto.customer,
            items: dto.items,
            shippingAddress: dto.shippingAddress,
            paymentDetails: {
                method: 'ONLINE',
                amount: dto.totalPrice,
                currency: 'INR',
                transactionId: dto.razorpay_payment_id,
            },
            shippingCost: dto.shippingCost,
            taxAmount: dto.taxAmount,
            totalPrice: dto.totalPrice,
            couponCode: dto.couponCode,
            notes: dto.notes,
        };

        let order: OrderDocument;
        try {
            order = await this.orderService.createOrder(orderData, {
                razorpayPaymentId: dto.razorpay_payment_id,
                razorpayOrderId: dto.razorpay_order_id,
            });
        } catch (orderError) {
            let existingOrder: OrderDocument | null;
            try {
                existingOrder = await this.orderService.findOrderByPaymentId(
                    dto.razorpay_payment_id,
                    user.id,
                );
            } catch (lookupError) {
                this.logger.error(
                    `Could not determine whether payment ${dto.razorpay_payment_id} already has an order`,
                    lookupError instanceof Error
                        ? lookupError.stack
                        : String(lookupError),
                );
                throw new BadRequestException(
                    `Payment was verified, but order status could not be confirmed. Contact support with payment ID ${dto.razorpay_payment_id}.`,
                );
            }
            if (existingOrder) {
                await this.orderService.markPaymentCheckoutCompleted(
                    dto.razorpay_order_id,
                    dto.razorpay_payment_id,
                    user.id,
                );
                await this.orderService.ensureOrderPlacedNotification(existingOrder);
                return HttpResponse.success(
                    existingOrder,
                    'Payment was already processed for this order',
                );
            }
            if (
                typeof orderError === 'object' &&
                orderError !== null &&
                'hasErrorLabel' in orderError &&
                typeof orderError.hasErrorLabel === 'function' &&
                orderError.hasErrorLabel('UnknownTransactionCommitResult')
            ) {
                this.logger.error(
                    `Transaction outcome is unknown for payment ${dto.razorpay_payment_id}`,
                    orderError instanceof Error
                        ? orderError.stack
                        : String(orderError),
                );
                throw new BadRequestException(
                    `Payment was verified, but the order result is still being confirmed. Retry with payment ID ${dto.razorpay_payment_id}; do not pay again.`,
                );
            }
            try {
                await this.paymentService.refundPayment(
                    dto.razorpay_payment_id,
                    dto.totalPrice,
                );
            } catch (refundError) {
                this.logger.error(
                    `Order creation failed and payment refund failed for payment ${dto.razorpay_payment_id}`,
                    refundError instanceof Error
                        ? refundError.stack
                        : String(refundError),
                );
                throw new BadRequestException(
                    `Payment was received but the order could not be completed and the automatic refund failed. Contact support with payment ID ${dto.razorpay_payment_id}.`,
                );
            }
            throw orderError;
        }

        await this.orderService.markPaymentCheckoutCompleted(
            dto.razorpay_order_id,
            dto.razorpay_payment_id,
            user.id,
        );
        return HttpResponse.success(order, 'Payment verified and order created');
    }

    @Post()
    @Auth()
    async createOrder(
        @Body() orderDetail: CreateOrderDto,
        @CurrentUser() user: AuthenticatedUser,
    ) {
        if (orderDetail.paymentDetails.method !== 'COD') {
            throw new BadRequestException(
                'Online orders must be created through payment verification',
            );
        }
        orderDetail.userId = user.id;
        const order = await this.orderService.createOrder(orderDetail);
        return HttpResponse.success(order, 'Order created successfully');
    }

    @Get()
    @Auth()
    async getUserOrders(
        @CurrentUser() user: AuthenticatedUser,
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        const pageNum = Number(page) || 1;
        const limitNum = Number(limit) || 10;
        const result = await this.orderService.getOrderByUserId(
            user.id,
            pageNum,
            limitNum,
        );
        return HttpResponse.success(result, 'Orders fetched successfully');
    }

    @Patch(':id/cancel')
    @Auth()
    async cancelUserOrder(
        @Param('id') orderId: string,
        @CurrentUser() user: AuthenticatedUser,
    ) {
        const order = await this.orderService.cancelUserOrder(orderId, user.id);
        return HttpResponse.success(order, 'Order cancelled');
    }

    @Get('admin')
    @Auth(UserRole.ADMIN)
    async getAdminOrders(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        const result = await this.orderService.getAllOrders(Number(page) || 1, Number(limit) || 10);
        return HttpResponse.success(result, 'Orders fetched successfully');
    }

    @Get('admin/earnings')
    @Auth(UserRole.ADMIN)
    async getAdminEarnings(
        @Query('startDate') startDate?: string,
        @Query('endDate') endDate?: string,
    ) {
        if (startDate && endDate && startDate > endDate) {
            throw new BadRequestException('Start date cannot be after end date');
        }

        const result = await this.orderService.getAdminEarnings(
            startDate ? parseIndiaDateBoundary(startDate, false) : undefined,
            endDate ? parseIndiaDateBoundary(endDate, true) : undefined,
        );
        return HttpResponse.success(result, 'Admin earnings fetched successfully');
    }

    @Get('admin/payment-checkouts/recovery')
    @Auth(UserRole.ADMIN)
    async getPaymentCheckoutRecoveries() {
        const recoveries =
            await this.orderService.getPaymentCheckoutRecoveries();
        return HttpResponse.success(
            recoveries,
            'Payment checkout recovery records fetched',
        );
    }

    @Patch('admin/:id/accept')
    @Auth(UserRole.ADMIN)
    async acceptOrder(@Param('id') orderId: string) {
        const order = await this.orderService.acceptOrder(orderId);
        return HttpResponse.success(order, 'Order moved to processing');
    }

    @Patch('admin/:id/ship')
    @Auth(UserRole.ADMIN)
    async shipOrder(
        @Param('id') orderId: string,
        @Body() dto: OrderMilestoneTrackingDto,
    ) {
        const order = await this.orderService.shipOrder(orderId, dto);
        return HttpResponse.success(order, 'Order marked as shipped');
    }

    @Post('admin/:id/tracking')
    @Auth(UserRole.ADMIN)
    async addTrackingEvent(
        @Param('id') orderId: string,
        @Body() dto: UpdateOrderTrackingDto,
    ) {
        const order = await this.orderService.addTrackingEvent(orderId, dto);
        return HttpResponse.success(order, 'Order tracking updated');
    }

    @Patch('admin/:id/deliver')
    @Auth(UserRole.ADMIN)
    async markOrderDelivered(
        @Param('id') orderId: string,
        @Body() dto: MarkOrderDeliveredDto,
    ) {
        const order = await this.orderService.markOrderDelivered(
            orderId,
            dto,
            dto.codPaymentReceived,
        );
        return HttpResponse.success(order, 'Order marked as delivered');
    }

    @Patch('admin/:id/cod-payment')
    @Auth(UserRole.ADMIN)
    async markCodPaymentReceived(@Param('id') orderId: string) {
        const order = await this.orderService.markCodPaymentReceived(orderId);
        return HttpResponse.success(order, 'COD payment marked as received');
    }

    @Patch('admin/:id/cancel')
    @Auth(UserRole.ADMIN)
    async cancelOrder(@Param('id') orderId: string) {
        const order = await this.orderService.cancelOrder(orderId);
        return HttpResponse.success(order, 'Order cancelled');
    }

    @Patch('admin/:id/refund')
    @Auth(UserRole.ADMIN)
    async refundCancelledOrder(@Param('id') orderId: string) {
        const order = await this.orderService.refundCancelledOrder(orderId);
        return HttpResponse.success(order, 'Order cancelled and refunded');
    }

    @Patch('admin/:id/return-request')
    @Auth(UserRole.ADMIN)
    async resolveReturnRequest(
        @Param('id') orderId: string,
        @Body() dto: ResolveReturnRequestDto,
    ) {
        const order = await this.orderService.resolveReturnRequest(
            orderId,
            dto.decision as ReturnRequestDecision,
            dto.reason,
        );
        const message =
            dto.decision === ReturnRequestDecision.ACCEPT
                ? order.returnRequest?.type === ReturnRequestType.EXCHANGE
                    ? 'Exchange accepted; replacement processing started'
                    : 'Return request approved'
                : 'Return or exchange request rejected';
        return HttpResponse.success(order, message);
    }

    @Patch('admin/:id/return-request/receive')
    @Auth(UserRole.ADMIN)
    async completeReturnRequest(@Param('id') orderId: string) {
        const order = await this.orderService.completeReturnRequest(orderId);
        return HttpResponse.success(order, 'Return received; refund processing started');
    }

    @Patch('admin/:id/return-request/manual-refund')
    @Auth(UserRole.ADMIN)
    async confirmManualReturnRefund(@Param('id') orderId: string) {
        const order = await this.orderService.confirmManualReturnRefund(orderId);
        return HttpResponse.success(order, 'Return refund processing started');
    }

    @Patch('admin/:id/exchange/complete')
    @Auth(UserRole.ADMIN)
    async completeExchangeRequest(@Param('id') orderId: string) {
        const order = await this.orderService.completeExchangeRequest(orderId);
        return HttpResponse.success(order, 'Exchange completed');
    }

    @Post(':id/return-request')
    @Auth()
    async requestReturn(
        @Param('id') orderId: string,
        @Body() dto: CreateReturnRequestDto,
        @CurrentUser() user: AuthenticatedUser,
    ) {
        const order = await this.orderService.requestReturn(
            orderId,
            user.id,
            dto.message,
            dto.type,
            dto.sourcePosterId,
            dto.quantity,
            dto.replacementPosterId,
        );
        return HttpResponse.success(order, 'Return or exchange request sent to admin');
    }

    @Get(':id/tracking')
    @Auth()
    async getOrderTracking(
        @Param('id') orderId: string,
        @CurrentUser() user: AuthenticatedUser,
    ) {
        const tracking = await this.orderService.getOrderTracking(
            orderId,
            user.id,
        );
        return HttpResponse.success(tracking, 'Order tracking fetched successfully');
    }

    @Get(':id')
    @Auth()
    async getOrderById(
        @Param('id') orderId: string,
        @CurrentUser() user: AuthenticatedUser,
    ) {
        const order = await this.orderService.getOrderById(orderId, user.id);
        return HttpResponse.success(order, 'Order fetched successfully');
    }
}