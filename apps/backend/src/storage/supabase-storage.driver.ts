import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageClient } from '@supabase/storage-js';
import type { Env } from '../common/config/env';
import { AppException } from '../common/exceptions/app.exception';
import {
  BucketStatus,
  MAX_SIGNED_URL_SECONDS,
  StorageService,
} from './storage.service';

@Injectable()
export class SupabaseStorageDriver
  extends StorageService
  implements OnModuleInit
{
  private readonly logger = new Logger(SupabaseStorageDriver.name);
  private readonly client?: StorageClient;
  private readonly bucket: string;
  private status: BucketStatus = 'unconfigured';

  constructor(config: ConfigService<Env, true>) {
    super();
    const url = config.get('SUPABASE_URL', { infer: true });
    const key = config.get('SUPABASE_KEY', { infer: true });
    this.bucket = config.get('SUPABASE_STORAGE_BUCKET', { infer: true });
    if (url && key) {
      this.client = new StorageClient(`${url.replace(/\/$/, '')}/storage/v1`, {
        apikey: key,
        Authorization: `Bearer ${key}`,
      });
      this.status = 'unknown';
    }
  }

  async onModuleInit(): Promise<void> {
    if (!this.client) {
      this.logger.warn('File storage is not configured; uploads will fail');
      return;
    }
    await this.checkBucket();
  }

  bucketStatus(): BucketStatus {
    return this.status;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    // Financial documents must never land in a publicly readable bucket.
    if (this.status === 'unknown') await this.checkBucket();
    if (this.status !== 'ok') throw this.failure('upload', this.status);
    const { error } = await this.api().upload(key, body, {
      contentType,
      upsert: false,
    });
    if (error) throw this.failure('upload', error.message);
  }

  async getStream(key: string): Promise<Readable> {
    const { data, error } = await this.api().download(key).asStream();
    if (error) throw this.failure('download', error.message);
    return Readable.fromWeb(data as ReadableStream);
  }

  async signedUrl(key: string, ttlSeconds: number): Promise<string> {
    const ttl = Math.min(ttlSeconds, MAX_SIGNED_URL_SECONDS);
    const { data, error } = await this.api().createSignedUrl(key, ttl);
    if (error) throw this.failure('sign', error.message);
    return data.signedUrl;
  }

  async delete(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    const { error } = await this.api().remove(keys);
    if (error) throw this.failure('delete', error.message);
  }

  private async checkBucket(): Promise<void> {
    const { data, error } = await this.client!.getBucket(this.bucket);
    if (data) {
      this.status = data.public ? 'public' : 'ok';
    } else {
      this.status = /not found/i.test(error?.message ?? '')
        ? 'missing'
        : 'unknown';
    }
    if (this.status !== 'ok') {
      this.logger.error(
        `Storage bucket "${this.bucket}" is not usable: ${this.status}`,
      );
    }
  }

  private api() {
    if (!this.client) throw this.failure('access', 'unconfigured');
    return this.client.from(this.bucket);
  }

  /** The provider's message is logged; signed URLs and keys never are. */
  private failure(operation: string, reason: string): AppException {
    this.logger.error(`Storage ${operation} failed: ${reason}`);
    return new AppException('PROCESSING_FAILED', 'File storage request failed');
  }
}
