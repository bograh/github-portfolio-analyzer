import { MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { RequestContextMiddleware } from './request-context.middleware';
import { AppLogger } from './app-logger.service';

@Module({
  providers: [RequestContextMiddleware, AppLogger],
  exports: [AppLogger],
})
export class ObservabilityModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}
