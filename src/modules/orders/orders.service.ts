import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { v4 as uuidv4 } from 'uuid';
import { Decimal } from '@prisma/client/runtime/library';
import { PrismaService } from '../../prisma/prisma.service';
import { Order, OrderStatus, OrderUpdateInput } from '../../common/entities/order.entity';
import { CreateOrderDto } from '../../common/dto/create-order.dto';
import { OrderResponseDto } from '../../common/dto/order-response.dto';
import { OrderNotFoundException } from '../../common/exceptions/order-not-found.exception';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('orders')
    private readonly ordersQueue: Queue,
  ) {}

  async createOrder(createOrderDto: CreateOrderDto): Promise<OrderResponseDto> {
    const orderId = uuidv4();

    this.logger.log(`Creating order ${orderId} for customer ${createOrderDto.customerId}`);

    const order = await this.prisma.order.create({
      data: {
        orderId,
        amount: new Decimal(createOrderDto.amount),
        currency: createOrderDto.currency.toUpperCase(),
        customerId: createOrderDto.customerId,
        status: OrderStatus.PENDING,
      },
    });

    this.logger.log(`Order ${orderId} saved to database`);

    await this.ordersQueue.add('process-order', { orderId });
    this.logger.log(`Order ${orderId} added to queue`);

    return {
      orderId: order.orderId,
      status: order.status as OrderStatus,
    };
  }

  async getOrder(orderId: string): Promise<OrderResponseDto> {
    this.logger.log(`Getting order ${orderId}`);

    const order = await this.prisma.order.findUnique({
      where: { orderId },
    });

    if (!order) {
      this.logger.warn(`Order ${orderId} not found`);
      throw new OrderNotFoundException(orderId);
    }

    const response: OrderResponseDto = {
      orderId: order.orderId,
      status: order.status as OrderStatus,
    };

    if (
      order.status !== OrderStatus.PENDING &&
      order.status !== OrderStatus.PROCESSING
    ) {
      response.amount = order.amount.toNumber();
      response.currency = order.currency;
      response.customerId = order.customerId;
      response.amountUsd = order.amountUsd?.toNumber();
      response.exchangeRateToUsd = order.exchangeRateToUsd?.toNumber();
      response.rateSource = order.rateSource as any;
      response.createdAt = order.createdAt;
      response.processedAt = order.processedAt;
    }

    return response;
  }

  async updateOrderStatus(
    orderId: string,
    status: OrderStatus,
    data?: OrderUpdateInput,
  ): Promise<void> {
    this.logger.log(`Updating order ${orderId} to status ${status}`);

    const updateData: any = { status, ...data };

    if (
      status !== OrderStatus.PENDING &&
      status !== OrderStatus.PROCESSING
    ) {
      updateData.processedAt = new Date();
    }

    if (updateData.exchangeRateToUsd !== undefined) {
      updateData.exchangeRateToUsd = new Decimal(updateData.exchangeRateToUsd);
    }

    if (updateData.amountUsd !== undefined) {
      updateData.amountUsd = new Decimal(updateData.amountUsd);
    }

    await this.prisma.order.update({
      where: { orderId },
      data: updateData,
    });
  }

  async findOrderById(orderId: string): Promise<Order> {
    const order = await this.prisma.order.findUnique({
      where: { orderId },
    });

    if (!order) {
      throw new OrderNotFoundException(orderId);
    }

    return order;
  }
}
