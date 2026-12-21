import {
  GetObjectCommand,
  HeadObjectCommand,
  NotFound,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { ObjectStorage, SignedUpload, StoredObjectInfo } from './object-storage.js'

export interface S3Options {
  bucket: string
  region: string
  /** For S3-compatible services (MinIO, Cloudflare R2, a local provider). Empty for AWS. */
  endpoint?: string
  accessKeyId: string
  secretAccessKey: string
  forcePathStyle: boolean
}

const UPLOAD_URL_SECONDS = 5 * 60
const DOWNLOAD_URL_SECONDS = 5 * 60

/** Works with AWS S3 and any S3-compatible service. */
export class S3ObjectStorage implements ObjectStorage {
  private readonly client: S3Client

  constructor(private readonly options: S3Options) {
    this.client = new S3Client({
      region: options.region,
      ...(options.endpoint && { endpoint: options.endpoint }),
      forcePathStyle: options.forcePathStyle,
      credentials: {
        accessKeyId: options.accessKeyId,
        secretAccessKey: options.secretAccessKey,
      },
    })
  }

  async signUpload(key: string, contentType: string, sizeBytes: number): Promise<SignedUpload> {
    // Content type, exact length and encryption are part of the signature: the client
    // can't upload a bigger file, another type, or an unencrypted object with this URL.
    const command = new PutObjectCommand({
      Bucket: this.options.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: sizeBytes,
      ServerSideEncryption: 'AES256',
    })
    const url = await getSignedUrl(this.client, command, {
      expiresIn: UPLOAD_URL_SECONDS,
      signableHeaders: new Set(['content-type', 'content-length', 'x-amz-server-side-encryption']),
    })
    return {
      url,
      headers: { 'content-type': contentType, 'x-amz-server-side-encryption': 'AES256' },
      expiresInSeconds: UPLOAD_URL_SECONDS,
    }
  }

  signDownload(key: string, expiresInSeconds = DOWNLOAD_URL_SECONDS): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.options.bucket,
        Key: key,
        ResponseContentDisposition: 'inline',
        ResponseCacheControl: 'private, no-store',
      }),
      { expiresIn: expiresInSeconds },
    )
  }

  async stat(key: string): Promise<StoredObjectInfo | null> {
    try {
      const head = await this.client.send(
        new HeadObjectCommand({ Bucket: this.options.bucket, Key: key }),
      )
      return { sizeBytes: head.ContentLength ?? 0, contentType: head.ContentType ?? null }
    } catch (error) {
      if (error instanceof NotFound || (error as { name?: string }).name === 'NotFound') return null
      throw error
    }
  }
}
