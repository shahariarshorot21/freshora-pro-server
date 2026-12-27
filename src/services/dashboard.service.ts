import { Types } from 'mongoose';
import { AppError } from '../errors/AppError.js';
import { ACTIVE_ORDER_STATUSES, ORDER_STATUS, PAYMENT_PROVIDERS, PAYMENT_STATUS } from '../constants/index.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Store } from '../models/Store.js';
import { Transaction } from '../models/Transaction.js';
import { User } from '../models/User.js';

// Revenue and sales include paid orders and active/delivered cash-on-delivery orders,
// but never cancelled orders or unpaid gateway orders.
const recognizedOrderMatch = {
  $or: [
    { paymentStatus: PAYMENT_STATUS.PAID },
    { paymentProvider: PAYMENT_PROVIDERS.COD, status: { $ne: ORDER_STATUS.CANCELLED } },
  ],
};

function statusBucketMatch(statuses: string[]) {
  return {
    $or: [
      { paymentStatus: PAYMENT_STATUS.PAID },
      { paymentProvider: PAYMENT_PROVIDERS.COD },
      { paymentStatus: PAYMENT_STATUS.PENDING },
    ],
    status: { $in: statuses },
  };
}

export async function adminDashboard(): Promise<Record<string, unknown>> {
  const [userStats, storeStats, productStats, orderTotals] = await Promise.all([
    User.aggregate([
      {
        $facet: {
          totals: [{ $count: 'total' }],
          byRole: [{ $group: { _id: '$role', count: { $sum: 1 } } }],
        },
      },
    ]),
    Store.aggregate([{ $group: { _id: null, total: { $sum: 1 }, active: { $sum: { $cond: ['$isActive', 1, 0] } } } }]),
    Product.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          lowStock: { $sum: { $cond: [{ $lte: [{ $subtract: ['$stock', '$reservedStock'] }, 5] }, 1, 0] } },
        },
      },
    ]),
    Order.aggregate([
      {
        $facet: {
          totals: [{ $count: 'total' }],
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          pendingOrders: [{ $match: statusBucketMatch(ACTIVE_ORDER_STATUSES) }, { $count: 'count' }],
          deliveredOrders: [{ $match: { status: ORDER_STATUS.DELIVERED } }, { $count: 'count' }],
          cancelledOrders: [{ $match: { status: ORDER_STATUS.CANCELLED } }, { $count: 'count' }],
          codPending: [
            {
              $match: {
                paymentProvider: PAYMENT_PROVIDERS.COD,
                paymentStatus: { $ne: PAYMENT_STATUS.PAID },
                status: { $ne: ORDER_STATUS.CANCELLED },
              },
            },
            { $group: { _id: null, orders: { $sum: 1 }, amount: { $sum: '$total' } } },
          ],
        },
      },
    ]),
  ]);

  const [sales, monthlySales, revenue, topStores, recentOrders] = await Promise.all([
    Order.aggregate([
      { $match: recognizedOrderMatch },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, orders: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $limit: 30 },
      { $project: { _id: 0, date: '$_id', orders: 1 } },
    ]),
    Order.aggregate([
      { $match: recognizedOrderMatch },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
          orders: { $sum: 1 },
          revenue: { $sum: '$total' },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 6 },
      { $project: { _id: 0, month: '$_id', orders: 1, revenue: { $round: ['$revenue', 2] } } },
    ]),
    Order.aggregate([
      { $match: recognizedOrderMatch },
      {
        $group: {
          _id: null,
          grossRevenue: { $sum: '$total' },
          averageOrderValue: { $avg: '$total' },
          orders: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0,
          grossRevenue: { $round: ['$grossRevenue', 2] },
          averageOrderValue: { $round: ['$averageOrderValue', 2] },
          orders: 1,
        },
      },
    ]),
    Order.aggregate([
      { $match: recognizedOrderMatch },
      { $unwind: '$items' },
      { $group: { _id: '$items.storeId', revenue: { $sum: '$items.lineTotal' }, orders: { $sum: 1 } } },
      { $lookup: { from: 'stores', localField: '_id', foreignField: '_id', as: 'store' } },
      { $unwind: { path: '$store', preserveNullAndEmptyArrays: true } },
      { $project: { _id: 0, storeId: '$_id', storeName: '$store.name', revenue: { $round: ['$revenue', 2] }, orders: 1 } },
      { $sort: { revenue: -1 } },
      { $limit: 10 },
    ]),
    Order.find().sort({ createdAt: -1 }).limit(10).lean(),
  ]);
  const customers = await User.find({
    _id: { $in: [...new Set(recentOrders.map((order) => String(order.userId)))] },
  }).select('name email phone').lean();
  const customerById = new Map(customers.map((user) => [String(user._id), {
    name: user.name,
    email: user.email,
    ...(user.phone ? { phone: user.phone } : {}),
  }]));

  const byRole: Record<string, number> = {};
  for (const item of userStats[0]?.byRole ?? []) {
    byRole[String(item._id)] = item.count;
  }
  const byStatus: Record<string, number> = {};
  for (const item of orderTotals[0]?.byStatus ?? []) {
    byStatus[String(item._id)] = item.count;
  }
  const totals = orderTotals[0];
  const codPending = totals?.codPending[0] ?? { orders: 0, amount: 0 };

  return {
    users: { total: userStats[0]?.totals[0]?.total ?? 0, byRole },
    stores: storeStats[0] ?? { total: 0, active: 0 },
    products: productStats[0] ?? { total: 0, lowStock: 0 },
    orders: {
      total: totals?.totals[0]?.total ?? 0,
      byStatus,
      pending: totals?.pendingOrders[0]?.count ?? 0,
      delivered: totals?.deliveredOrders[0]?.count ?? 0,
      cancelled: totals?.cancelledOrders[0]?.count ?? 0,
      codPendingOrders: codPending.orders,
      codPendingAmount: Math.round(codPending.amount * 100) / 100,
    },
    sales,
    monthlySales,
    revenue: revenue[0] ?? { grossRevenue: 0, averageOrderValue: 0, orders: 0 },
    topStores,
    recentOrders: recentOrders.map((order) => ({
      ...order,
      customer: customerById.get(String(order.userId)) ?? null,
    })),
  };
}

export async function managerDashboard(managerId: string): Promise<Record<string, unknown>> {
  const stores = await Store.find({ managerId }).select('_id').lean();
  const storeIds = stores.map((store) => store._id as Types.ObjectId);
  if (!storeIds.length) throw AppError.notFound('No store assigned to this manager', 'MANAGER_STORE_NOT_FOUND');

  const [productStats, orderStats, revenue, monthlySales, topProducts, lowStock] = await Promise.all([
    Product.aggregate([
      { $match: { storeId: { $in: storeIds } } },
      { $group: { _id: null, total: { $sum: 1 }, active: { $sum: { $cond: ['$isActive', 1, 0] } } } },
    ]),
    Order.aggregate([
      { $match: { 'items.storeId': { $in: storeIds } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: { ...recognizedOrderMatch, 'items.storeId': { $in: storeIds } } },
      { $unwind: '$items' },
      { $match: { 'items.storeId': { $in: storeIds } } },
      {
        $group: {
          _id: null,
          revenue: { $sum: '$items.lineTotal' },
          unitsSold: { $sum: '$items.quantity' },
          orders: { $sum: 1 },
        },
      },
      { $project: { _id: 0, revenue: { $round: ['$revenue', 2] }, unitsSold: 1, orders: 1 } },
    ]),
    Order.aggregate([
      { $match: { ...recognizedOrderMatch, 'items.storeId': { $in: storeIds } } },
      { $unwind: '$items' },
      { $match: { 'items.storeId': { $in: storeIds } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
          revenue: { $sum: '$items.lineTotal' },
          unitsSold: { $sum: '$items.quantity' },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 6 },
      { $project: { _id: 0, month: '$_id', revenue: { $round: ['$revenue', 2] }, unitsSold: 1 } },
    ]),
    Order.aggregate([
      { $match: { ...recognizedOrderMatch, 'items.storeId': { $in: storeIds } } },
      { $unwind: '$items' },
      { $match: { 'items.storeId': { $in: storeIds } } },
      { $group: { _id: '$items.productId', name: { $first: '$items.name' }, revenue: { $sum: '$items.lineTotal' }, units: { $sum: '$items.quantity' } } },
      { $sort: { revenue: -1 } },
      { $limit: 10 },
    ]),
    Product.find({ storeId: { $in: storeIds }, $expr: { $lte: [{ $subtract: ['$stock', '$reservedStock'] }, '$lowStockThreshold'] } })
      .select('name sku stock reservedStock lowStockThreshold')
      .lean(),
  ]);

  const ordersByStatus = orderStats.reduce<Record<string, number>>((acc, item) => {
    acc[String(item._id)] = item.count;
    return acc;
  }, {});
  const totalOrders = Object.values(ordersByStatus).reduce((sum, count) => sum + count, 0);

  return {
    storeIds: storeIds.map(String),
    products: productStats[0] ?? { total: 0, active: 0 },
    orders: {
      total: totalOrders,
      byStatus: ordersByStatus,
      pending: ACTIVE_ORDER_STATUSES.reduce((sum, status) => sum + (ordersByStatus[status] ?? 0), 0),
      delivered: ordersByStatus[ORDER_STATUS.DELIVERED] ?? 0,
      cancelled: ordersByStatus[ORDER_STATUS.CANCELLED] ?? 0,
    },
    ordersByStatus,
    revenue: revenue[0] ?? { revenue: 0, unitsSold: 0, orders: 0 },
    monthlySales,
    topProducts,
    lowStock,
  };
}

export async function customerDashboard(userId: string): Promise<Record<string, unknown>> {
  const [orderStats, spend, addressCount, transactionCount] = await Promise.all([
    Order.aggregate([
      { $match: { userId: new Types.ObjectId(userId) } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: { userId: new Types.ObjectId(userId), ...recognizedOrderMatch } },
      { $group: { _id: null, totalSpent: { $sum: '$total' }, orders: { $sum: 1 } } },
      { $project: { _id: 0, totalSpent: { $round: ['$totalSpent', 2] }, orders: 1 } },
    ]),
    User.findById(userId).select('+addresses').lean(),
    Transaction.countDocuments({ userId }),
  ]);

  const recentOrders = await Order.find({ userId }).sort({ createdAt: -1 }).limit(5).lean();
  return {
    ordersByStatus: orderStats.reduce<Record<string, number>>((acc, item) => {
      acc[String(item._id)] = item.count;
      return acc;
    }, {}),
    spending: spend[0] ?? { totalSpent: 0, orders: 0 },
    savedAddresses: addressCount?.addresses?.length ?? 0,
    transactions: transactionCount,
    recentOrders,
    activeOrderStatuses: ACTIVE_ORDER_STATUSES,
  };
}
