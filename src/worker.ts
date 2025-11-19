import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Worker');

  const app = await NestFactory.createApplicationContext(AppModule);

  logger.log('Orders Worker started, listening for new orders');

  process.on('SIGINT', async () => {
    logger.log('Shutting down worker gracefully');
    await app.close();
    logger.log('Worker stopped');
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    logger.log('Shutting down worker gracefully');
    await app.close();
    logger.log('Worker stopped');
    process.exit(0);
  });
}

bootstrap();
