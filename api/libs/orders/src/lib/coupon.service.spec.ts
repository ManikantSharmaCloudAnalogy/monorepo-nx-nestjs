import { BadRequestException, ConflictException } from '@nestjs/common';
import { CouponDiscountType } from '@poster-parlor-api/models';
import { Types } from 'mongoose';
import { CouponService } from './coupon.service';

const userId = '507f1f77bcf86cd799439011';
const couponId = '507f1f77bcf86cd799439012';

const makeCoupon = (overrides: Record<string, unknown> = {}) => ({
  _id: { toString: () => couponId },
  code: 'WELCOME20',
  discountType: CouponDiscountType.PERCENTAGE,
  discountValue: 20,
  minimumOrderAmount: 100,
  maximumDiscount: 50,
  usageLimit: null,
  usageCount: 0,
  isActive: true,
  startsAt: new Date('2026-01-01T00:00:00.000Z'),
  expiresAt: undefined,
  ...overrides,
});

const createService = (
  coupon = makeCoupon(),
  alreadyRedeemed: unknown = null,
) => {
  const couponModel = {
    findOne: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(coupon),
    }),
  };
  const redemptionModel = {
    exists: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(alreadyRedeemed),
    }),
  };
  const orderModel = {
    exists: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    }),
  };
  const paymentCheckoutModel = {
    exists: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    }),
  };
  return {
    service: new CouponService(
      couponModel as never,
      redemptionModel as never,
      orderModel as never,
      paymentCheckoutModel as never,
    ),
    couponModel,
    redemptionModel,
    orderModel,
    paymentCheckoutModel,
  };
};

describe('CouponService.validateCoupon', () => {
  it('normalizes codes, applies percentage caps, and returns a rounded discount', async () => {
    const { service, couponModel } = createService();

    const result = await service.validateCoupon(' welcome20 ', userId, 500);

    expect(couponModel.findOne).toHaveBeenCalledWith({
      code: 'WELCOME20',
      isActive: true,
    });
    expect(result).toMatchObject({
      couponId,
      code: 'WELCOME20',
      discountAmount: 50,
    });
  });

  describe('CouponService.listAvailableCoupons', () => {
    it('only lists active-order coupons the customer has not redeemed and shows their savings', async () => {
      const eligibleCoupon = makeCoupon();
      const redeemedCoupon = makeCoupon({
        _id: { toString: () => '507f1f77bcf86cd799439013' },
        code: 'USED20',
      });
      const couponModel = {
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([
              eligibleCoupon,
              redeemedCoupon,
              makeCoupon({
                _id: { toString: () => '507f1f77bcf86cd799439014' },
                code: 'MIN500',
                minimumOrderAmount: 500,
              }),
            ]),
          }),
        }),
      };
      const redemptionModel = {
        distinct: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([
            new Types.ObjectId('507f1f77bcf86cd799439013'),
          ]),
        }),
      };
      const service = new CouponService(
        couponModel as never,
        redemptionModel as never,
        {} as never,
        {} as never,
      );

      const result = await service.listAvailableCoupons(userId, 250);

      expect(couponModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          isActive: true,
          startsAt: { $lte: expect.any(Date) },
          $and: expect.any(Array),
        }),
      );
      expect(redemptionModel.distinct).toHaveBeenCalledWith(
        'couponId',
        { userId: new Types.ObjectId(userId) },
      );
      expect(result).toEqual([
        expect.objectContaining({
          couponId,
          couponCode: 'WELCOME20',
          discountAmount: 50,
        }),
      ]);
    });
  });

  describe('CouponService.deactivateCoupon', () => {
    it('uses the supported option to return the updated coupon', async () => {
      const updatedCoupon = makeCoupon({ isActive: false });
      const couponModel = {
        findByIdAndUpdate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(updatedCoupon),
        }),
      };
      const service = new CouponService(
        couponModel as never,
        {} as never,
        {} as never,
        {} as never,
      );

      await expect(service.deactivateCoupon(couponId)).resolves.toBe(updatedCoupon);

      expect(couponModel.findByIdAndUpdate).toHaveBeenCalledWith(
        couponId,
        { $set: { isActive: false } },
        { returnDocument: 'after' },
      );
    });
  });

  describe('CouponService.permanentlyDeleteCoupon', () => {
    it('deletes a coupon only when no usage or history references exist', async () => {
      const coupon = makeCoupon();
      const query = (value: unknown) => ({
        exec: jest.fn().mockResolvedValue(value),
      });
      const couponModel = {
        findById: jest.fn().mockReturnValue(query(coupon)),
        findOneAndDelete: jest.fn().mockReturnValue(query(coupon)),
      };
      const redemptionModel = { exists: jest.fn().mockReturnValue(query(null)) };
      const orderModel = { exists: jest.fn().mockReturnValue(query(null)) };
      const paymentCheckoutModel = {
        exists: jest.fn().mockReturnValue(query(null)),
      };
      const service = new CouponService(
        couponModel as never,
        redemptionModel as never,
        orderModel as never,
        paymentCheckoutModel as never,
      );

      await expect(service.permanentlyDeleteCoupon(couponId)).resolves.toBe(coupon);

      expect(redemptionModel.exists).toHaveBeenCalledWith({
        couponId: coupon._id,
      });
      expect(orderModel.exists).toHaveBeenCalledWith({
        'coupon.couponId': coupon._id,
      });
      expect(paymentCheckoutModel.exists).toHaveBeenCalledWith({
        couponId: coupon._id,
        status: {
          $in: [
            'CREATED',
            'PROCESSING',
            'REFUNDING',
            'REFUND_FAILED',
            'RECOVERY_REQUIRED',
          ],
        },
      });
      expect(couponModel.findOneAndDelete).toHaveBeenCalledWith({
        _id: coupon._id,
        usageCount: 0,
      });
    });

    it.each([
      ['usage count', { usageCount: 1 }, null, null, null],
      ['redemption', {}, { _id: 'redemption' }, null, null],
      ['order history', {}, null, { _id: 'order' }, null],
      ['active payment checkout', {}, null, null, { _id: 'checkout' }],
    ])(
      'blocks deletion when %s exists',
      async (_reason, overrides, redemption, order, checkout) => {
        const coupon = makeCoupon(overrides);
        const query = (value: unknown) => ({
          exec: jest.fn().mockResolvedValue(value),
        });
        const couponModel = {
          findById: jest.fn().mockReturnValue(query(coupon)),
          findOneAndDelete: jest.fn().mockReturnValue(query(coupon)),
        };
        const service = new CouponService(
          couponModel as never,
          { exists: jest.fn().mockReturnValue(query(redemption)) } as never,
          { exists: jest.fn().mockReturnValue(query(order)) } as never,
          { exists: jest.fn().mockReturnValue(query(checkout)) } as never,
        );

        await expect(service.permanentlyDeleteCoupon(couponId)).rejects.toThrow(
          ConflictException,
        );
        expect(couponModel.findOneAndDelete).not.toHaveBeenCalled();
      },
    );
  });

  describe('CouponService.createCoupon and redemption limits', () => {
    it('creates codes in normalized form with a valid default start date', async () => {
      let savedValues:
        | { code?: unknown; startsAt?: unknown }
        | undefined;
      class FakeCouponModel {
        constructor(values: Record<string, unknown>) {
          savedValues = values as { code?: unknown; startsAt?: unknown };
        }

        async save() {
          return savedValues;
        }
      }
      const service = new CouponService(
        FakeCouponModel as never,
        {} as never,
        {} as never,
        {} as never,
      );

      await service.createCoupon({
        code: ' spring_10 ',
        discountType: CouponDiscountType.PERCENTAGE,
        discountValue: 10,
      });

      expect(savedValues?.code).toBe('SPRING_10');
      expect(savedValues?.startsAt).toBeInstanceOf(Date);
      expect(Number.isNaN((savedValues?.startsAt as Date).getTime())).toBe(false);
    });

    it('rejects a redemption if the global usage limit was reached after validation', async () => {
      const session = {};
      const couponModel = {
        findOneAndUpdate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(null),
        }),
      };
      const service = new CouponService(
        couponModel as never,
        {} as never,
        {} as never,
        {} as never,
      );

      await expect(
        service.redeemCoupon(
          { couponId, code: 'WELCOME20', discountAmount: 50 },
          userId,
          new Types.ObjectId('507f1f77bcf86cd799439013'),
          session as never,
          true,
        ),
      ).rejects.toThrow('This coupon is no longer available or has reached its usage limit');
      expect(couponModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ _id: couponId, $and: expect.any(Array) }),
        { $inc: { usageCount: 1 } },
        { session, returnDocument: 'after' },
      );
    });
  });

  it('rejects coupons that have not started or have expired', async () => {
    const future = createService(
      makeCoupon({ startsAt: new Date(Date.now() + 60_000) }),
    );
    await expect(
      future.service.validateCoupon('WELCOME20', userId, 500),
    ).rejects.toThrow(BadRequestException);

    const expired = createService(
      makeCoupon({ expiresAt: new Date(Date.now() - 60_000) }),
    );
    await expect(
      expired.service.validateCoupon('WELCOME20', userId, 500),
    ).rejects.toThrow('This coupon is not active or has expired');
  });

  it('rejects coupons below the minimum order and coupons already redeemed by this customer', async () => {
    const belowMinimum = createService();
    await expect(
      belowMinimum.service.validateCoupon('WELCOME20', userId, 99),
    ).rejects.toThrow('Add 1 more to use this coupon');

    const alreadyUsed = createService(makeCoupon(), { _id: 'redemption' });
    await expect(
      alreadyUsed.service.validateCoupon('WELCOME20', userId, 500),
    ).rejects.toThrow('You have already used this coupon');
  });

  it('rejects exhausted coupons and never discounts more than the subtotal', async () => {
    const exhausted = createService(
      makeCoupon({ usageLimit: 2, usageCount: 2 }),
    );
    await expect(
      exhausted.service.validateCoupon('WELCOME20', userId, 500),
    ).rejects.toThrow('This coupon has reached its usage limit');

    const fixed = createService(
      makeCoupon({
        discountType: CouponDiscountType.FIXED,
        discountValue: 500,
        maximumDiscount: undefined,
      }),
    );
    const result = await fixed.service.validateCoupon(
      'WELCOME20',
      userId,
      120,
    );
    expect(result.discountAmount).toBe(120);
  });
});
