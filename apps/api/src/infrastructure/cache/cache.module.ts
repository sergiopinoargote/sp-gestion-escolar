import { Global, Module } from '@nestjs/common';
import { MemoryCache } from './memory-cache';

@Global()
@Module({
  providers: [{ provide: MemoryCache, useFactory: () => new MemoryCache() }],
  exports: [MemoryCache],
})
export class CacheModule {}
