import { Process, Processor } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';
import { OrdersService } from './orders.service';
import { CurrencyService } from '../currency/currency.service';
import { OrderStatus } from '../../common/entities/order.entity';

@Processor('orders')
export class OrdersProcessor {
  private readonly logger = new Logger(OrdersProcessor.name);

  constructor(
    private readonly ordersService: OrdersService,
    private readonly currencyService: CurrencyService,
  ) {}

  @Process('process-order')
  async handleProcessOrder(job: Job<{ orderId: string }>) {
    const { orderId } = job.data;

    this.logger.log(`Processing order ${orderId}`);

    try {
      await this.ordersService.updateOrderStatus(orderId, OrderStatus.PROCESSING);

      const order = await this.ordersService.findOrderById(orderId);

      if (order.amount.toNumber() <= 0) {
        this.logger.warn(`Order ${orderId} has invalid amount: ${order.amount.toNumber()}`);
        await this.ordersService.updateOrderStatus(orderId, OrderStatus.INVALID);
        return;
      }

      const currencyRate = await this.currencyService.getExchangeRate(order.currency);

      if (!currencyRate) {
        this.logger.warn(`Failed to get exchange rate for ${order.currency}`);
        await this.ordersService.updateOrderStatus(orderId, OrderStatus.INVALID);
        return;
      }

      const amountUsd = order.amount.toNumber() * currencyRate.rate;

      this.logger.log(`Order ${orderId}: ${order.amount.toNumber()} ${order.currency} = $${amountUsd.toFixed(2)} USD (rate: ${currencyRate.rate}, source: ${currencyRate.source})`);

      let finalStatus: OrderStatus;

      if (amountUsd < 100) {
        finalStatus = OrderStatus.APPROVED;
      } else if (amountUsd >= 100 && amountUsd <= 1000) {
        finalStatus = OrderStatus.NEEDS_MANUAL_REVIEW;
      } else {
        finalStatus = OrderStatus.REJECTED;
      }

      this.logger.log(`Order ${orderId} final status: ${finalStatus}`);

      await this.ordersService.updateOrderStatus(orderId, finalStatus, {
        exchangeRateToUsd: currencyRate.rate,
        rateSource: currencyRate.source,
        amountUsd: amountUsd,
      });

      this.logger.log(`Order ${orderId} processed successfully`);

    } catch (error) {
      this.logger.error(`Error processing order ${orderId}: ${error.message}`, error.stack);
      await this.ordersService.updateOrderStatus(orderId, OrderStatus.INVALID);
      throw error;
    }
  }
}
