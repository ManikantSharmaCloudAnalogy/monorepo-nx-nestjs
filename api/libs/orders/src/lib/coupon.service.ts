import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  Coupon,
  CouponDocument,
  CouponDiscountType,
  CouponRedemption,
  CouponRedemptionDocument,
  CreateCouponDto,
  Order,
  OrderDocument,
  PaymentCheckout,
  PaymentCheckoutDocument,
  PaymentCheckoutStatus,
  UpdateCouponDto,
} from '@poster-parlor-api/models';
import { ClientSession, Model, Types } from 'mongoose';

export interface CouponOrderSnapshot {
  couponId: string;
  code: string;
  discountAmount: number;
}

export interface CouponValidation extends CouponOrderSnapshot {
  discountType: CouponDiscountType;
  discountValue: number;
}

export interface AvailableCoupon {
  couponId: string;
  couponCode: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minimumOrderAmount: number;
  maximumDiscount?: number;
  discountAmount: number;
  expiresAt?: Date;
}

type CouponDefinitionInput = {
  code?: string;
  discountType?: CouponDiscountType;
  discountValue?: number;
  minimumOrderAmount?: number;
  maximumDiscount?: number | null;
  usageLimit?: number | null;
  isActive?: boolean;
  startsAt?: string | Date;
  expiresAt?: string | Date | null;
};

@Injectable()
export class CouponService {
  constructor(
    @InjectModel(Coupon.name)
    private readonly couponModel: Model<CouponDocument>,
    @InjectModel(CouponRedemption.name)
    private readonly redemptionModel: Model<CouponRedemptionDocument>,
    @InjectModel(Order.name)
    private readonly orderModel: Model<OrderDocument>,
    @InjectModel(PaymentCheckout.name)
    private readonly paymentCheckoutModel: Model<PaymentCheckoutDocument>,
  ) {}

  async listCoupons(): Promise<CouponDocument[]> {
    return this.couponModel.find().sort({ createdAt: -1 }).exec();
  }

  async listAvailableCoupons(
    userId: string,
    subtotal: number,
  ): Promise<AvailableCoupon[]> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Customer account is invalid');
    }
    if (!Number.isFinite(subtotal) || subtotal <= 0) {
      throw new BadRequestException('Order subtotal must be greater than zero');
    }

    const now = new Date();
    const [coupons, redeemedCouponIds] = await Promise.all([
      this.couponModel
        .find({
          isActive: true,
          startsAt: { $lte: now },
          $and: [
            {
              $or: [
                { expiresAt: null },
                { expiresAt: { $exists: false } },
                { expiresAt: { $gt: now } },
              ],
            },
            {
              $or: [
                { usageLimit: null },
                { usageLimit: { $exists: false } },
                { $expr: { $lt: ['$usageCount', '$usageLimit'] } },
              ],
            },
          ],
        })
        .sort({ createdAt: -1 })
        .exec(),
      this.redemptionModel
        .distinct('couponId', { userId: new Types.ObjectId(userId) })
        .exec(),
    ]);
    const redeemedIds = new Set(redeemedCouponIds.map((id) => id.toString()));

    return coupons
      .filter(
        (coupon) =>
          subtotal >= coupon.minimumOrderAmount &&
          !redeemedIds.has(coupon._id.toString()),
      )
      .map((coupon) => {
        const calculatedDiscount =
          coupon.discountType === CouponDiscountType.PERCENTAGE
            ? Math.round((subtotal * coupon.discountValue) / 100)
            : Math.round(coupon.discountValue);
        const cappedDiscount = Math.min(
          calculatedDiscount,
          coupon.maximumDiscount ?? calculatedDiscount,
        );

        return {
          couponId: coupon._id.toString(),
          couponCode: coupon.code,
          discountType: coupon.discountType,
          discountValue: coupon.discountValue,
          minimumOrderAmount: coupon.minimumOrderAmount,
          maximumDiscount: coupon.maximumDiscount,
          discountAmount: Math.min(subtotal, Math.round(cappedDiscount)),
          expiresAt: coupon.expiresAt,
        };
      });
  }

  async createCoupon(dto: CreateCouponDto): Promise<CouponDocument> {
    const values = this.normalizeDefinition(dto);
    try {
      return await new this.couponModel(values).save();
    } catch (error) {
      this.throwForDuplicateCode(error);
      throw error;
    }
  }

  async updateCoupon(
    id: string,
    dto: UpdateCouponDto,
  ): Promise<CouponDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid coupon ID');
    }
    const coupon = await this.couponModel.findById(id).exec();
    if (!coupon) throw new NotFoundException('Coupon not found');

    const values = this.normalizeDefinition(
      {
        code: dto.code ?? coupon.code,
        discountType: dto.discountType ?? coupon.discountType,
        discountValue: dto.discountValue ?? coupon.discountValue,
        minimumOrderAmount:
          dto.minimumOrderAmount ?? coupon.minimumOrderAmount,
        maximumDiscount:
          dto.maximumDiscount === undefined
            ? coupon.maximumDiscount
            : dto.maximumDiscount ?? undefined,
        usageLimit:
          dto.usageLimit === undefined ? coupon.usageLimit : dto.usageLimit,
        isActive: dto.isActive ?? coupon.isActive,
        startsAt:
          dto.startsAt === undefined
            ? coupon.startsAt.toISOString()
            : dto.startsAt,
        expiresAt:
          dto.expiresAt === undefined
            ? coupon.expiresAt?.toISOString()
            : dto.expiresAt ?? undefined,
      },
      coupon.usageCount,
    );
    Object.assign(coupon, values);
    try {
      return await coupon.save();
    } catch (error) {
      this.throwForDuplicateCode(error);
      throw error;
    }
  }

  async deactivateCoupon(id: string): Promise<CouponDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid coupon ID');
    }
    const coupon = await this.couponModel
      .findByIdAndUpdate(
        id,
        { $set: { isActive: false } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!coupon) throw new NotFoundException('Coupon not found');
    return coupon;
  }

  async permanentlyDeleteCoupon(id: string): Promise<CouponDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid coupon ID');
    }

    const coupon = await this.couponModel.findById(id).exec();
    if (!coupon) throw new NotFoundException('Coupon not found');

    const [redemption, order, paymentCheckout] = await Promise.all([
      this.redemptionModel.exists({ couponId: coupon._id }).exec(),
      this.orderModel.exists({ 'coupon.couponId': coupon._id }).exec(),
      this.paymentCheckoutModel
        .exists({
          couponId: coupon._id,
          status: {
            $in: [
              PaymentCheckoutStatus.CREATED,
              PaymentCheckoutStatus.PROCESSING,
              PaymentCheckoutStatus.REFUNDING,
              PaymentCheckoutStatus.REFUND_FAILED,
              PaymentCheckoutStatus.RECOVERY_REQUIRED,
            ],
          },
        })
        .exec(),
    ]);

    if (coupon.usageCount > 0 || redemption || order || paymentCheckout) {
      throw new ConflictException(
        'This coupon has usage or order history and cannot be permanently deleted. Deactivate it instead.',
      );
    }

    const deletedCoupon = await this.couponModel
      .findOneAndDelete({ _id: coupon._id, usageCount: 0 })
      .exec();
    if (!deletedCoupon) {
      throw new ConflictException(
        'This coupon changed while deletion was in progress. Refresh and try again.',
      );
    }
    return deletedCoupon;
  }

  async validateCoupon(
    code: string,
    userId: string,
    subtotal: number,
  ): Promise<CouponValidation> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Customer account is invalid');
    }
    if (!Number.isFinite(subtotal) || subtotal <= 0) {
      throw new BadRequestException('Order subtotal must be greater than zero');
    }
    const normalizedCode = this.normalizeCode(code);
    const coupon = await this.couponModel
      .findOne({ code: normalizedCode, isActive: true })
      .exec();
    const now = new Date();
    if (!coupon || coupon.startsAt > now || (coupon.expiresAt && coupon.expiresAt <= now)) {
      throw new BadRequestException('This coupon is not active or has expired');
    }
    if (
      coupon.usageLimit != null &&
      coupon.usageCount >= coupon.usageLimit
    ) {
      throw new BadRequestException('This coupon has reached its usage limit');
    }
    if (subtotal < coupon.minimumOrderAmount) {
      throw new BadRequestException(
        `Add ${Math.ceil(coupon.minimumOrderAmount - subtotal)} more to use this coupon`,
      );
    }
    const alreadyRedeemed = await this.redemptionModel
      .exists({
        couponId: coupon._id,
        userId: new Types.ObjectId(userId),
      })
      .exec();
    if (alreadyRedeemed) {
      throw new BadRequestException('You have already used this coupon');
    }

    const calculatedDiscount =
      coupon.discountType === CouponDiscountType.PERCENTAGE
        ? Math.round((subtotal * coupon.discountValue) / 100)
        : Math.round(coupon.discountValue);
    const cappedDiscount = Math.min(
      calculatedDiscount,
      coupon.maximumDiscount ?? calculatedDiscount,
    );
    const discountAmount = Math.min(subtotal, Math.round(cappedDiscount));

    return {
      couponId: coupon._id.toString(),
      code: coupon.code,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      discountAmount,
    };
  }

  async redeemCoupon(
    validation: CouponOrderSnapshot,
    userId: string,
    orderId: Types.ObjectId,
    session: ClientSession,
    requireActive: boolean,
  ): Promise<void> {
    const now = new Date();
    const conditions: Record<string, unknown>[] = [
      {
        $or: [
          { usageLimit: null },
          { usageLimit: { $exists: false } },
          { $expr: { $lt: ['$usageCount', '$usageLimit'] } },
        ],
      },
    ];
    if (requireActive) {
      conditions.push(
        { isActive: true, startsAt: { $lte: now } },
        {
          $or: [
            { expiresAt: null },
            { expiresAt: { $exists: false } },
            { expiresAt: { $gt: now } },
          ],
        },
      );
    }

    const coupon = await this.couponModel
      .findOneAndUpdate(
        { _id: validation.couponId, $and: conditions },
        { $inc: { usageCount: 1 } },
        { session, returnDocument: 'after' },
      )
      .exec();
    if (!coupon) {
      throw new BadRequestException(
        'This coupon is no longer available or has reached its usage limit',
      );
    }

    try {
      await new this.redemptionModel({
        couponId: coupon._id,
        userId: new Types.ObjectId(userId),
        orderId,
        code: validation.code,
        discountAmount: validation.discountAmount,
      }).save({ session });
    } catch (error) {
      if (this.isDuplicateKeyError(error)) {
        throw new BadRequestException('You have already used this coupon');
      }
      throw error;
    }
  }

  private normalizeDefinition(
    input: CreateCouponDto | UpdateCouponDto | CouponDefinitionInput,
    existingUsageCount = 0,
  ) {
    const values = input;
    const code = this.normalizeCode(String(values.code ?? ''));
    const discountType = values.discountType as CouponDiscountType;
    const discountValue = Number(values.discountValue);
    const minimumOrderAmount = Number(values.minimumOrderAmount ?? 0);
    const maximumDiscount =
      values.maximumDiscount == null
        ? undefined
        : Number(values.maximumDiscount);
    const usageLimit =
      values.usageLimit == null ? null : Number(values.usageLimit);
    const startsAt =
      values.startsAt == null
        ? new Date()
        : values.startsAt instanceof Date
          ? values.startsAt
          : new Date(values.startsAt);
    const expiresAt =
      values.expiresAt == null
        ? undefined
        : values.expiresAt instanceof Date
          ? values.expiresAt
          : new Date(values.expiresAt);

    if (
      !Object.values(CouponDiscountType).includes(discountType) ||
      !Number.isFinite(discountValue) ||
      discountValue <= 0 ||
      (discountType === CouponDiscountType.PERCENTAGE && discountValue > 100)
    ) {
      throw new BadRequestException('Coupon discount configuration is invalid');
    }
    if (!Number.isFinite(minimumOrderAmount) || minimumOrderAmount < 0) {
      throw new BadRequestException('Minimum order amount must be non-negative');
    }
    if (
      maximumDiscount !== undefined &&
      (!Number.isFinite(maximumDiscount) || maximumDiscount <= 0)
    ) {
      throw new BadRequestException('Maximum discount must be greater than zero');
    }
    if (
      maximumDiscount !== undefined &&
      discountType !== CouponDiscountType.PERCENTAGE
    ) {
      throw new BadRequestException(
        'Maximum discount can only be set for percentage coupons',
      );
    }
    if (
      usageLimit !== null &&
      (!Number.isInteger(usageLimit) || usageLimit < 1)
    ) {
      throw new BadRequestException('Usage limit must be a positive integer');
    }
    if (usageLimit !== null && usageLimit < existingUsageCount) {
      throw new BadRequestException(
        'Usage limit cannot be lower than the number of redemptions already made',
      );
    }
    if (
      Number.isNaN(startsAt.getTime()) ||
      (expiresAt && Number.isNaN(expiresAt.getTime())) ||
      (expiresAt && expiresAt <= startsAt)
    ) {
      throw new BadRequestException('Coupon dates are invalid');
    }

    return {
      code,
      discountType,
      discountValue,
      minimumOrderAmount,
      maximumDiscount,
      usageLimit,
      isActive: values.isActive !== false,
      startsAt,
      expiresAt,
    };
  }

  private normalizeCode(code: string): string {
    const normalized = code.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(normalized)) {
      throw new BadRequestException(
        'Coupon code must be 3-32 letters, numbers, underscores, or hyphens',
      );
    }
    return normalized;
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    );
  }

  private throwForDuplicateCode(error: unknown): void {
    if (this.isDuplicateKeyError(error)) {
      throw new ConflictException('A coupon with this code already exists');
    }
  }
}
