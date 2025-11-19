import { ConfigService } from '@nestjs/config';
import { redisStore } from 'cache-manager-ioredis-yet';

export const getRedisConfig = async (configService: ConfigService) => ({
  store: await redisStore({
    host: configService.get('REDIS_HOST', 'localhost'),
    port: configService.get<number>('REDIS_PORT', 6379),
    ttl: configService.get<number>('CURRENCY_CACHE_TTL', 300) * 1000,
  }),
});
