export interface SignedUpload {
  url: string
  /** Headers the client must send with the PUT, exactly as given (they are signed). */
  headers: Record<string, string>
  expiresInSeconds: number
}

export interface StoredObjectInfo {
  sizeBytes: number
  contentType: string | null
}

/**
 * Private file storage (KYC documents). Files are never public: clients upload and
 * read only through short-lived signed URLs. S3 today; GCS or a local provider in
 * Bangladesh can implement the same interface.
 */
export interface ObjectStorage {
  signUpload(key: string, contentType: string, sizeBytes: number): Promise<SignedUpload>
  signDownload(key: string, expiresInSeconds?: number): Promise<string>
  /** Null when no object exists under `key`. */
  stat(key: string): Promise<StoredObjectInfo | null>
}

export const OBJECT_STORAGE = Symbol('OBJECT_STORAGE')
