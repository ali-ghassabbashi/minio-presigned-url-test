import * as Minio from 'minio';
import { Readable } from 'stream';

export class MinioService {
  private minioClient: Minio.Client;
  private bucketName: string;
  private uploadStatuses: Map<string, { status: 'pending' | 'uploading' | 'completed' | 'failed', timestamp: Date, objectName: string }> = new Map();
  private uploadValidations: Map<string, { maxSize: number, allowedMimeTypes: string[], allowedExtensions: string[], contentType: string }> = new Map();

  constructor() {
    this.minioClient = new Minio.Client({
      endPoint: process.env.MINIO_ENDPOINT || 'localhost',
      port: parseInt(process.env.MINIO_PORT || '9100'),
      useSSL: process.env.MINIO_USE_SSL === 'true',
      accessKey: process.env.MINIO_ACCESS_KEY || 'minioadmin',
      secretKey: process.env.MINIO_SECRET_KEY || 'minioadmin',
    });
    this.bucketName = process.env.MINIO_BUCKET_NAME || 'test-bucket';
  }

  /**
   * Initialize MinIO connection and create bucket if it doesn't exist
   */
  async initialize(): Promise<void> {
    try {
      const bucketExists = await this.minioClient.bucketExists(this.bucketName);
      if (!bucketExists) {
        await this.minioClient.makeBucket(this.bucketName, 'us-east-1');
        console.log(`Bucket '${this.bucketName}' created successfully`);
      } else {
        console.log(`Bucket '${this.bucketName}' already exists`);
      }
    } catch (error) {
      console.error('Error initializing MinIO:', error);
      throw error;
    }
  }

  /**
   * Upload a file to MinIO
   */
  async uploadFile(objectName: string, fileStream: Readable, size: number, contentType?: string): Promise<string> {
    try {
      const metaData = {
        'Content-Type': contentType || 'application/octet-stream',
      };

      await this.minioClient.putObject(this.bucketName, objectName, fileStream, size, metaData);

      return `File '${objectName}' uploaded successfully`;
    } catch (error) {
      console.error('Error uploading file:', error);
      throw error;
    }
  }

  /**
   * Download a file from MinIO
   */
  async downloadFile(objectName: string): Promise<Readable> {
    try {
      return await this.minioClient.getObject(this.bucketName, objectName);
    } catch (error) {
      console.error('Error downloading file:', error);
      throw error;
    }
  }

  /**
   * Get file info
   */
  async getFileInfo(objectName: string): Promise<Minio.BucketItemStat> {
    try {
      return await this.minioClient.statObject(this.bucketName, objectName);
    } catch (error) {
      console.error('Error getting file info:', error);
      throw error;
    }
  }

  /**
   * List all files in the bucket
   */
  async listFiles(): Promise<Minio.BucketItem[]> {
    try {
      const files: Minio.BucketItem[] = [];
      const stream = this.minioClient.listObjects(this.bucketName, '', true);

      return new Promise((resolve, reject) => {
        stream.on('data', (obj: any) => files.push(obj));
        stream.on('error', reject);
        stream.on('end', () => resolve(files));
      });
    } catch (error) {
      console.error('Error listing files:', error);
      throw error;
    }
  }

  /**
   * Delete a file from MinIO
   */
  async deleteFile(objectName: string): Promise<string> {
    try {
      await this.minioClient.removeObject(this.bucketName, objectName);
      return `File '${objectName}' deleted successfully`;
    } catch (error) {
      console.error('Error deleting file:', error);
      throw error;
    }
  }

  /**
   * Generate a presigned URL for file access (download)
   */
  async getPresignedUrl(objectName: string, expiry: number = 7 * 24 * 60 * 60): Promise<string> {
    try {
      return await this.minioClient.presignedGetObject(this.bucketName, objectName, expiry);
    } catch (error) {
      console.error('Error generating presigned URL:', error);
      throw error;
    }
  }

  /**
   * Generate a presigned URL for file upload (PUT method - less secure)
   */
  async getPresignedUploadUrl(objectName: string, expiry: number = 24 * 60 * 60): Promise<string> {
    try {
      const presignedUrl = await this.minioClient.presignedPutObject(this.bucketName, objectName, expiry);
      return presignedUrl;
    } catch (error) {
      console.error('Error generating presigned upload URL:', error);
      throw error;
    }
  }

  /**
   * Get presigned POST policy for secure file upload with constraints
   */
  async getPresignedPostPolicy(
    objectName: string, 
    constraints: {
      maxSize?: number;
      allowedMimeTypes?: string[];
      allowedExtensions?: string[];
      expiry?: number;
      contractId?: string;
    } = {}
  ): Promise<{
    url: string;
    fields: { [key: string]: string };
    objectName: string;
    fullPath: string;
  }> {
    try {
      const {
        maxSize = 10 * 1024 * 1024, // 10MB default
        allowedMimeTypes = ['image/jpeg', 'image/png', 'image/gif'],
        allowedExtensions = ['jpg', 'jpeg', 'png', 'gif'],
        expiry = 3600, // 1 hour default
        contractId = '123e4567-e89b-12d3-a456-426614174000' // Hard-coded UUID for now
      } = constraints;

      // Create contract-specific directory path
      const contractPath = `contract-${contractId}`;
      const fullObjectPath = `${contractPath}/${objectName}`;

      // Create policy with strict constraints
      const policy = this.minioClient.newPostPolicy();
      
      // Set expiration
      policy.setExpires(new Date(Date.now() + expiry * 1000));
      
      // Set bucket
      policy.setBucket(this.bucketName);
      
      // Set key (full object path) - this enforces the exact path and filename
      policy.setKey(fullObjectPath);
      
      // Set content length range (enforces file size)
      policy.setContentLengthRange(1, maxSize);
      
      // Set content type (enforces MIME type)
      if (allowedMimeTypes.length === 1) {
        policy.setContentType(allowedMimeTypes[0]);
      } else if (allowedMimeTypes.length > 1) {
        // For multiple allowed types, we'll use startsWith
        policy.setContentType('image/');
      }
      
      // Note: MinIO PostPolicy doesn't support regex conditions for key validation
      // Extension validation is handled at the backend level in the route handler
      // The policy enforces: bucket, key (exact path), content-type, and size
      // For extension validation, we rely on backend validation before policy creation
      
      // Generate presigned POST
      const presignedPost = await this.minioClient.presignedPostPolicy(policy);
      
      return {
        url: presignedPost.postURL,
        fields: presignedPost.formData,
        objectName: fullObjectPath,
        fullPath: fullObjectPath
      };
    } catch (error) {
      console.error('Error generating presigned POST policy:', error);
      throw error;
    }
  }

  /**
   * Check if file exists (upload completed)
   */
  async checkFileExists(objectName: string): Promise<boolean> {
    try {
      await this.minioClient.statObject(this.bucketName, objectName);
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get detailed file metadata for validation
   */
  async getFileMetadata(objectName: string): Promise<{
    exists: boolean;
    metadata?: Minio.BucketItemStat;
    contentType?: string;
    size?: number;
    etag?: string;
    lastModified?: Date;
    userMetadata?: { [key: string]: string };
  }> {
    const fullObjectPath = `contract-123e4567-e89b-12d3-a456-426614174000/${objectName}`;
    try {
      const stat = await this.minioClient.statObject(this.bucketName, fullObjectPath);
      return {
        exists: true,
        metadata: stat,
        contentType: stat.metaData['content-type'] || stat.metaData['Content-Type'],
        size: stat.size,
        etag: stat.etag,
        lastModified: stat.lastModified,
        userMetadata: stat.metaData
      };
    } catch (error) {
      return {
        exists: false
      };
    }
  }

  /**
   * Download file content for validation (first few bytes for file type detection)
   */
  async getFileContentSample(objectName: string, maxBytes: number = 1024): Promise<Buffer> {
    try {
      const stream = await this.minioClient.getObject(this.bucketName, objectName);
      const chunks: Buffer[] = [];
      let totalBytes = 0;

      return new Promise((resolve, reject) => {
        stream.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
          totalBytes += chunk.length;
          
          if (totalBytes >= maxBytes) {
            stream.destroy(); // Stop reading
            resolve(Buffer.concat(chunks).slice(0, maxBytes));
          }
        });

        stream.on('end', () => {
          resolve(Buffer.concat(chunks));
        });

        stream.on('error', (error) => {
          reject(error);
        });
      });
    } catch (error) {
      console.error('Error reading file content:', error);
      throw error;
    }
  }

  /**
   * Validate file content against expected type
   */
  async validateFileContent(objectName: string, expectedMimeType: string): Promise<{
    isValid: boolean;
    declaredMimeType: string;
    detectedMimeType?: string;
    fileSignature?: string;
    error?: string;
  }> {
    try {
      // Get file metadata
      const metadata = await this.getFileMetadata(objectName);
      console.log('metadata', metadata, objectName);
      if (!metadata.exists) {
        return {
          isValid: false,
          declaredMimeType: expectedMimeType,
          error: 'File not found'
        };
      }

      const declaredMimeType = metadata.contentType || 'unknown';
      
      // Get file content sample for validation
      const contentSample = await this.getFileContentSample(objectName, 512);
      
      // Detect file type from content (magic bytes)
      const detectedMimeType = this.detectMimeTypeFromContent(contentSample);
      const fileSignature = contentSample.slice(0, 16).toString('hex').toUpperCase();

      // Validate
      const isValid = this.isMimeTypeCompatible(declaredMimeType, detectedMimeType);

      return {
        isValid,
        declaredMimeType,
        detectedMimeType,
        fileSignature,
        error: isValid ? undefined : `Content type mismatch: declared '${declaredMimeType}' but detected '${detectedMimeType}'`
      };
    } catch (error) {
      return {
        isValid: false,
        declaredMimeType: expectedMimeType,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Detect MIME type from file content (magic bytes)
   */
  private detectMimeTypeFromContent(content: Buffer): string {
    // PNG signature
    if (content.length >= 8 && 
        content[0] === 0x89 && content[1] === 0x50 && 
        content[2] === 0x4E && content[3] === 0x47 &&
        content[4] === 0x0D && content[5] === 0x0A && 
        content[6] === 0x1A && content[7] === 0x0A) {
      return 'image/png';
    }

    // JPEG signature
    if (content.length >= 3 && 
        content[0] === 0xFF && content[1] === 0xD8 && content[2] === 0xFF) {
      return 'image/jpeg';
    }

    // GIF signature
    if (content.length >= 6 && 
        content.slice(0, 6).toString() === 'GIF87a' || 
        content.slice(0, 6).toString() === 'GIF89a') {
      return 'image/gif';
    }

    // PDF signature
    if (content.length >= 4 && 
        content.slice(0, 4).toString() === '%PDF') {
      return 'application/pdf';
    }

    // ZIP signature (for various formats)
    if (content.length >= 4 && 
        content[0] === 0x50 && content[1] === 0x4B && 
        content[2] === 0x03 && content[3] === 0x04) {
      return 'application/zip';
    }

    // Microsoft Office documents (ZIP-based)
    if (content.length >= 4 && 
        content[0] === 0x50 && content[1] === 0x4B && 
        content[2] === 0x03 && content[3] === 0x04) {
      // Could be DOCX, XLSX, PPTX, etc. - would need more sophisticated detection
      return 'application/zip';
    }

    return 'application/octet-stream'; // Unknown
  }

  /**
   * Check if declared and detected MIME types are compatible
   */
  private isMimeTypeCompatible(declared: string, detected: string): boolean {
    // Exact match
    if (declared === detected) {
      return true;
    }

    // Handle generic image/ type
    if (declared === 'image/' && detected.startsWith('image/')) {
      return true;
    }

    // Handle specific image types
    const imageTypes = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
    if (imageTypes.includes(declared) && imageTypes.includes(detected)) {
      return true;
    }

    // Handle application types
    if (declared.startsWith('application/') && detected.startsWith('application/')) {
      return true;
    }

    return false;
  }

  /**
   * Test connection to MinIO
   */
  async testConnection(): Promise<boolean> {
    try {
      console.log('MinIO Config:', {
        endPoint: process.env.MINIO_ENDPOINT || 'localhost',
        port: parseInt(process.env.MINIO_PORT || '9100'),
        accessKey: process.env.MINIO_ACCESS_KEY || 'minioadmin',
        secretKey: process.env.MINIO_SECRET_KEY ? '***hidden***' : 'minioadmin',
        useSSL: process.env.MINIO_USE_SSL === 'true'
      });
      
      await this.minioClient.listBuckets();
      return true;
    } catch (error) {
      console.error('MinIO connection test failed:', error);
      return false;
    }
  }
}
