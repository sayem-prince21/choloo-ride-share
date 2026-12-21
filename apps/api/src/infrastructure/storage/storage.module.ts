import { Global, Module, ServiceUnavailableException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '../../config/env.js'
import { OBJECT_STORAGE } from './object-storage.js'
import type { ObjectStorage } from './object-storage.js'
import { S3ObjectStorage } from './s3-object-storage.js'

/** Used in development when no bucket is configured: KYC uploads answer 503. */
const notConfigured: ObjectStorage = {
  signUpload: () => Promise.reject(unavailable()),
  signDownload: () => Promise.reject(unavailable()),
  stat: () => Promise.reject(unavailable()),
}
function unavailable() {
  return new ServiceUnavailableException(
    'File storage is not configured (set STORAGE_BUCKET and the STORAGE_* keys)',
  )
}

@Global()
@Module({
  providers: [
    {
      provide: OBJECT_STORAGE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): ObjectStorage => {
        const bucket = config.get('STORAGE_BUCKET', { infer: true })
        const accessKeyId = config.get('STORAGE_ACCESS_KEY_ID', { infer: true })
        const secretAccessKey = config.get('STORAGE_SECRET_ACCESS_KEY', { infer: true })
        if (!bucket || !accessKeyId || !secretAccessKey) return notConfigured
        return new S3ObjectStorage({
          bucket,
          accessKeyId,
          secretAccessKey,
          region: config.get('STORAGE_REGION', { infer: true }),
          endpoint: config.get('STORAGE_ENDPOINT', { infer: true }),
          forcePathStyle: config.get('STORAGE_FORCE_PATH_STYLE', { infer: true }),
        })
      },
    },
  ],
  exports: [OBJECT_STORAGE],
})
export class StorageModule {}
