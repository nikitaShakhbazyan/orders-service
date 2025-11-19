import { Order as PrismaOrder } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

export enum OrderStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  APPROVED = 'approved',
  NEEDS_MANUAL_REVIEW = 'needs_manual_review',
  REJECTED = 'rejected',
  INVALID = 'invalid',
}

export enum RateSource {
  LIVE = 'live',
  CACHE = 'cache',
}

export type Order = PrismaOrder;

export type OrderCreateInput = {
  orderId: string;
  amount: number | Decimal;
  currency: string;
  customerId: string;
  status: string;
};

export type OrderUpdateInput = {
  status?: string;
  exchangeRateToUsd?: number | Decimal;
  rateSource?: string;
  amountUsd?: number | Decimal;
  processedAt?: Date;
};
