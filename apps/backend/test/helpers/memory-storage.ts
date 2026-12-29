import { Readable } from 'node:stream';
import {
  BucketStatus,
  StorageService,
} from '../../src/storage/storage.service';

/** Test double: integration tests never write to the real bucket. */
export class MemoryStorage extends StorageService {
  readonly objects = new Map<string, Buffer>();

  put(key: string, body: Buffer): Promise<void> {
    this.objects.set(key, body);
    return Promise.resolve();
  }

  getStream(key: string): Promise<Readable> {
    const body = this.objects.get(key);
    return body
      ? Promise.resolve(Readable.from([body]))
      : Promise.reject(new Error('missing object'));
  }

  signedUrl(key: string, ttlSeconds: number): Promise<string> {
    return Promise.resolve(`memory://${key}?ttl=${ttlSeconds}`);
  }

  delete(keys: string[]): Promise<void> {
    keys.forEach((key) => this.objects.delete(key));
    return Promise.resolve();
  }

  bucketStatus(): BucketStatus {
    return 'ok';
  }
}
