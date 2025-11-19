import { Injectable, Logger, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import axios, { AxiosInstance, AxiosError } from 'axios';
import { CurrencyRate } from '../../common/interfaces/currency-rate.interface';
import { RateSource } from '../../common/entities/order.entity';

@Injectable()
export class CurrencyService {
  private readonly logger = new Logger(CurrencyService.name);
  private readonly httpClient: AxiosInstance;
  private readonly apiUrl: string;
  private readonly cacheTtl: number;
  private readonly maxRetries = 2;
  private readonly retryDelay = 1000;

  constructor(
    private readonly configService: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {
    this.apiUrl = this.configService.get('COINGECKO_API_URL', 'https://api.coingecko.com/api/v3');
    this.cacheTtl = this.configService.get<number>('CURRENCY_CACHE_TTL', 300);
    this.httpClient = axios.create({
      baseURL: this.apiUrl,
      timeout: 10000,
    });
  }

  async getExchangeRate(currency: string): Promise<CurrencyRate | null> {
    const normalizedCurrency = currency.toUpperCase();
    const cacheKey = `currency_rate_${normalizedCurrency}_USD`;

    this.logger.log(`Getting exchange rate for ${normalizedCurrency}`);

    try {
      const cachedRate = await this.cacheManager.get<CurrencyRate>(cacheKey);

      if (cachedRate) {
        this.logger.log(`Using cached rate for ${normalizedCurrency}: ${cachedRate.rate} USD`);
        return {
          rate: cachedRate.rate,
          source: RateSource.CACHE,
          timestamp: cachedRate.timestamp,
        };
      }

      this.logger.log(`Cache miss, fetching from API for ${normalizedCurrency}`);
      const liveRate = await this.fetchRateWithRetry(normalizedCurrency);

      if (liveRate !== null) {
        const rateData: CurrencyRate = {
          rate: liveRate,
          source: RateSource.LIVE,
          timestamp: Date.now(),
        };

        await this.cacheManager.set(cacheKey, rateData, this.cacheTtl * 1000);
        this.logger.log(`Fetched and cached rate for ${normalizedCurrency}: ${liveRate} USD`);

        return rateData;
      }

      this.logger.warn(`Could not fetch rate for ${normalizedCurrency}`);
      return null;

    } catch (error) {
      this.logger.error(`Error fetching rate for ${normalizedCurrency}: ${error.message}`);

      const cachedRate = await this.cacheManager.get<CurrencyRate>(cacheKey);
      if (cachedRate) {
        this.logger.log(`Using cached rate after error for ${normalizedCurrency}`);
        return {
          rate: cachedRate.rate,
          source: RateSource.CACHE,
          timestamp: cachedRate.timestamp,
        };
      }

      return null;
    }
  }

  private async fetchRateWithRetry(currency: string): Promise<number | null> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          this.logger.log(`Retry ${attempt}/${this.maxRetries} for ${currency}`);
          await this.sleep(this.retryDelay * attempt);
        }

        const rate = await this.fetchRateFromApi(currency);
        return rate;

      } catch (error) {
        lastError = error;

        if (this.isRetryableError(error)) {
          this.logger.warn(`Retryable error on attempt ${attempt + 1}: ${error.message}`);
          continue;
        }

        this.logger.error(`Non-retryable error for ${currency}: ${error.message}`);
        return null;
      }
    }

    this.logger.error(`All retry attempts failed for ${currency}`);
    return null;
  }

  private async fetchRateFromApi(currency: string): Promise<number | null> {
    try {
      if (currency === 'USD') {
        return 1.0;
      }

      const coinId = this.getCoinId(currency);
      if (!coinId) {
        this.logger.warn(`Currency ${currency} is not supported`);
        return null;
      }

      this.logger.log(`Calling CoinGecko API for ${currency}`);
      const response = await this.httpClient.get('/simple/price', {
        params: {
          ids: coinId,
          vs_currencies: 'usd',
        },
      });

      const rate = response.data?.[coinId]?.usd;
      if (!rate) {
        this.logger.warn(`No rate found in API response for ${currency}`);
        return null;
      }

      return rate;

    } catch (error) {
      if (axios.isAxiosError(error)) {
        const axiosError = error as AxiosError;
        this.logger.error(`API error for ${currency}: ${axiosError.response?.status} - ${axiosError.message}`);
      }
      throw error;
    }
  }

  private getCoinId(currency: string): string | null {
    const mapping: Record<string, string> = {
      'BTC': 'bitcoin',
      'ETH': 'ethereum',
      'EUR': 'euro-coin',
      'GBP': 'british-pound',
      'JPY': 'japanese-yen',
      'CHF': 'swiss-franc',
      'CAD': 'canadian-dollar',
      'AUD': 'australian-dollar',
    };

    return mapping[currency] || null;
  }

  private isRetryableError(error: any): boolean {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError;

      if (axiosError.code === 'ECONNABORTED' ||
          axiosError.code === 'ETIMEDOUT' ||
          axiosError.code === 'ECONNREFUSED') {
        return true;
      }

      const status = axiosError.response?.status;
      return status >= 500 && status < 600;
    }

    return false;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
