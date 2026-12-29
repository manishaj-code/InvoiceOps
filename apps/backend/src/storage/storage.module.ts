import { Global, Module } from '@nestjs/common';
import { StorageService } from './storage.service';
import { SupabaseStorageDriver } from './supabase-storage.driver';

@Global()
@Module({
  providers: [{ provide: StorageService, useClass: SupabaseStorageDriver }],
  exports: [StorageService],
})
export class StorageModule {}
