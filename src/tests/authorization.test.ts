import './setupEnv.js';
import { describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { AppError } from '../errors/AppError.js';
import type { IOrder } from '../interfaces/catalog.interface.js';

describe('order authorization', () => {
  it('allows a store manager to access orders containing their assigned store only', async () => {
    const managerId = new Types.ObjectId().toString();
    const storeId = new Types.ObjectId();
    const otherStoreId = new Types.ObjectId();

    vi.doMock('../models/Store.js', () => ({
      Store: { find: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue([{ _id: storeId }]) }) }) },
    }));

    const { getOrder } = await import('../services/order.service.js');
    const { Order } = await import('../models/Order.js');
    const findById = vi.spyOn(Order, 'findById');
    const makeOrder = (orderStoreId: Types.ObjectId): HydratedDocument<IOrder> => ({
      userId: new Types.ObjectId(),
      items: [{ storeId: orderStoreId }],
      toObject: () => ({}),
    }) as HydratedDocument<IOrder>;

    findById.mockResolvedValue(makeOrder(storeId));
    await expect(getOrder(new Types.ObjectId().toString(), managerId, 'store_manager')).resolves.toBeDefined();

    findById.mockResolvedValue(makeOrder(otherStoreId));
    await expect(getOrder(new Types.ObjectId().toString(), managerId, 'store_manager')).rejects.toMatchObject({
      statusCode: 403,
      code: 'ORDER_ACCESS_DENIED',
    } satisfies Partial<AppError>);

    findById.mockRestore();
    vi.doUnmock('../models/Store.js');
  });
});
