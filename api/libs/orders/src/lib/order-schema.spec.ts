import { model, Schema } from 'mongoose';
import { OrderReturnRequestSchema } from '../../../models/src/schema/return-request.schema';

describe('OrderSchema return request', () => {
  const TestOrderModel = model(
    'OrderReturnRequestRegressionTest',
    new Schema({
      customer: { type: Schema.Types.Mixed },
      returnRequest: {
        type: OrderReturnRequestSchema,
        required: false,
      },
    }),
  );

  it('validates an order without a return request', async () => {
    const order = new TestOrderModel({ customer: { name: 'Customer' } });
    await expect(order.validate()).resolves.toBeUndefined();
  });

  it('stores the request type as a string and validates a return case', async () => {
    const order = new TestOrderModel({
      returnRequest: {
        message: 'Damaged print',
        type: 'RETURN',
        status: 'REQUESTED',
        requestedAt: new Date(),
      },
    });

    await expect(order.validate()).resolves.toBeUndefined();
    expect(order.get('returnRequest.type')).toBe('RETURN');
  });
});
