import { OrderStatus, RateSource } from '../entities/order.entity';

export class OrderResponseDto {
  orderId: string;
  status: OrderStatus;
  amount?: number;
  currency?: string;
  customerId?: string;
  amountUsd?: number;
  exchangeRateToUsd?: number;
  rateSource?: RateSource;
  createdAt?: Date;
  processedAt?: Date;
}
