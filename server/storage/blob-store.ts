import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { AwsClient } from 'aws4fetch';
import type { Config } from '../config';

/** Where pictures live. Ids are content hashes, so an object never changes. */
export interface BlobStore {
  put(id: string, data: Buffer, type: string): Promise<void>;
  get(id: string): Promise<Buffer | null>;
  delete(id: string): Promise<void>;
}

class FileStore implements BlobStore {
  constructor(private readonly directory: string) {}

  /** Ids are validated as hex before they get here. */
  private path(id: string): string {
    return join(this.directory, id.slice(0, 2), id);
  }

  async put(id: string, data: Buffer): Promise<void> {
    const path = this.path(id);
    const partial = `${path}.${randomUUID()}`;
    await mkdir(dirname(path), { recursive: true });
    await writeFile(partial, data);
    // Readers never see half a file.
    await rename(partial, path);
  }

  async get(id: string): Promise<Buffer | null> {
    try {
      return await readFile(this.path(id));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async delete(id: string): Promise<void> {
    await rm(this.path(id), { force: true });
  }
}

type S3Config = Extract<Config['storage'], { kind: 's3' }>;

class S3Store implements BlobStore {
  private readonly client: AwsClient;
  private readonly base: string;

  constructor({ endpoint, bucket, region, accessKeyId, secretAccessKey }: S3Config) {
    this.client = new AwsClient({ accessKeyId, secretAccessKey, region, service: 's3', retries: 3 });
    this.base = `${endpoint.replace(/\/$/, '')}/${bucket}/assets`;
  }

  private async request(id: string, init: RequestInit, accept: readonly number[] = []): Promise<Response> {
    const response = await this.client.fetch(`${this.base}/${id}`, init);
    if (!response.ok && !accept.includes(response.status)) throw new Error(`Object storage answered ${response.status} to ${init.method} ${id}`);
    return response;
  }

  async put(id: string, data: Buffer, type: string): Promise<void> {
    await this.request(id, { method: 'PUT', body: new Uint8Array(data), headers: { 'content-type': type } });
  }

  async get(id: string): Promise<Buffer | null> {
    const response = await this.request(id, { method: 'GET' }, [404]);
    return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
  }

  async delete(id: string): Promise<void> {
    await this.request(id, { method: 'DELETE' }, [404]);
  }
}

export const createBlobStore = (storage: Config['storage']): BlobStore =>
  storage.kind === 's3' ? new S3Store(storage) : new FileStore(storage.directory);
