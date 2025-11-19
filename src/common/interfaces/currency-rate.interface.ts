import { RateSource } from '../entities/order.entity';

export interface CurrencyRate {
  rate: number;
  source: RateSource;
  timestamp: number;
}

export interface CachedCurrencyRate extends CurrencyRate {
  expiresAt: number;
}
