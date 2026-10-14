import {
    BadRequestException,
    Body,
    Controller,
    Get,
    Param,
    Post,
    Query,
} from '@nestjs/common';
import { Auth, AuthenticatedUser, CurrentUser } from '@poster-parlor-api/auth';
import {
    CreateOrderDto,
    InitiatePaymentDto,
    OrderStatus,
    VerifyPaymentAndCreateOrderDto,
} from '@poster-parlor-api/models';
import { HttpResponse } from '@poster-parlor-api/utils';
import { OrderService } from './order.service';
import { PaymentService } from './payment.service';

@Controller('orders')
export class OrderController {
    constructor(
        private readonly orderService: OrderService,
        private readonly paymentService: PaymentService,
    ) {}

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
        const priceBreakdown = this.orderService.getPriceBreakdown(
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
            status: OrderStatus.PROCESSING,
            shippingCost: dto.shippingCost,
            taxAmount: dto.taxAmount,
            totalPrice: dto.totalPrice,
            notes: dto.notes,
        };

        const order = await this.orderService.createOrder(orderData, {
            razorpayPaymentId: dto.razorpay_payment_id,
            razorpayOrderId: dto.razorpay_order_id,
        });

        return HttpResponse.success(order, 'Payment verified and order created');
    }

    @Post()
    @Auth()
    async createOrder(
        @Body() orderDetail: CreateOrderDto,
        @CurrentUser() user: AuthenticatedUser,
    ) {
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