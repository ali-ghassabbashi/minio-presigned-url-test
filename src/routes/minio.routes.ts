import { Request, Response, Router } from 'express';
import { MinioService } from '../services/minio.service';

const router = Router();

// Create a shared MinioService instance for upload tracking
// We'll initialize it lazily to ensure environment variables are loaded
let sharedMinioService: MinioService | null = null;

function getSharedMinioService(): MinioService {
  if (!sharedMinioService) {
    sharedMinioService = new MinioService();
  }
  return sharedMinioService;
}

/**
 * Test MinIO connection
 */
router.get('/test-connection', async (req: Request, res: Response) => {
  try {
    const minioService = new MinioService();
    const isConnected = await minioService.testConnection();
    return res.json({
      success: true,
      message: isConnected ? 'MinIO connection successful' : 'MinIO connection failed',
      connected: isConnected,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error testing MinIO connection',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Initialize MinIO (create bucket if not exists)
 */
router.post('/initialize', async (req: Request, res: Response) => {
  try {
    const minioService = new MinioService();
    await minioService.initialize();
    return res.json({
      success: true,
      message: 'MinIO initialized successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error initializing MinIO',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * List all files
 */
router.get('/files', async (req: Request, res: Response) => {
  try {
    const minioService = new MinioService();
    const files = await minioService.listFiles();
    return res.json({
      success: true,
      files: files.map(file => ({
        name: file.name,
        size: file.size,
        lastModified: file.lastModified,
        etag: file.etag,
      })),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error listing files',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Get detailed file metadata
 */
router.get('/files/:objectName/metadata', async (req: Request, res: Response) => {
  try {
    const { objectName } = req.params;
    const metadata = await getSharedMinioService().getFileMetadata(objectName);
    
    if (!metadata.exists) {
      return res.status(404).json({
        success: false,
        message: 'File not found'
      });
    }
    
    return res.json({
      success: true,
      metadata: {
        objectName,
        contentType: metadata.contentType,
        size: metadata.size,
        etag: metadata.etag,
        lastModified: metadata.lastModified,
        userMetadata: metadata.userMetadata
      }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error getting file metadata',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Get file info
 */
router.get('/files/:objectName', async (req: Request, res: Response) => {
  try {
    const minioService = new MinioService();
    const { objectName } = req.params;
    const objectPath = `contract-123e4567-e89b-12d3-a456-426614174000/${objectName}`;
    const fileInfo = await minioService.getFileInfo(objectPath);

    return res.json({
      success: true,
      fileInfo: {
        name: objectName,
        size: fileInfo.size,
        lastModified: fileInfo.lastModified,
        etag: fileInfo.etag,
        contentType: fileInfo.metaData['content-type'],
        metaData: fileInfo.metaData,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error getting file info',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Download a file
 */
router.get('/download/:objectName', async (req: Request, res: Response) => {
  try {
    const minioService = new MinioService();
    const { objectName } = req.params;
    const fileStream = await minioService.downloadFile(objectName);

    // Set appropriate headers
    res.setHeader('Content-Disposition', `attachment; filename="${objectName}"`);

    // Pipe the file stream to response
    fileStream.pipe(res);
    return;
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error downloading file',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Get presigned URL for file access (download)
 */
router.get('/presigned-url/:objectName', async (req: Request, res: Response) => {
  try {
    const minioService = new MinioService();
    const { objectName } = req.params;

    const presignedUrl = await minioService.getPresignedUrl(
      objectName,
      3600, // 1 hour
    );

    return res.json({
      success: true,
      presignedUrl,
      objectName,
      type: 'download',
      expiry: 3600, // 1 hour
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error generating presigned URL',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Get secure presigned POST policy for file upload (RECOMMENDED)
 * This enforces constraints at MinIO level - client cannot bypass them
 */
router.post('/presigned-post-policy', async (req: Request, res: Response) => {
  try {
    const { objectName } = req.body;

    if (!objectName) {
      return res.status(400).json({
        success: false,
        message: 'objectName is required',
      });
    }

    const allowedExtensions = ['jpg', 'jpeg', 'png', 'gif'];

    // Validate file extension
    if (allowedExtensions.length > 0) {
      const fileExtension = objectName.split('.').pop()?.toLowerCase();
      if (!fileExtension || !allowedExtensions.includes(fileExtension)) {
        return res.status(400).json({
          success: false,
          message: `File type not allowed. Allowed types: ${allowedExtensions.join(', ')}`,
          allowedExtensions
        });
      }
    }

    // Generate upload ID for tracking
    const uploadId = `${objectName}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    // Get secure presigned POST policy with constraints
    const presignedPost = await getSharedMinioService().getPresignedPostPolicy(objectName, {
      maxSize: 5 * 1024 * 1024, // 5MB default
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/gif'],
      allowedExtensions: ['jpg', 'jpeg', 'png', 'gif'],
      expiry: 3600 // 1 hour
    });

    return res.json({
      success: true,
      uploadId,
      objectName: presignedPost.fullPath, // Return full path including contract directory
      originalFileName: objectName, // Keep original filename for reference
      type: 'secure_post_upload',
      expiry: 3600,
      constraints: {
        maxSize:  5 * 1024 * 1024,
        allowedMimeTypes: ['image/jpeg', 'image/png', 'image/gif'],
        allowedExtensions:  ['jpg', 'jpeg', 'png', 'gif']
      },
      presignedPost: {
        url: presignedPost.url,
        fields: presignedPost.fields
      },
      instructions: {
        method: 'POST',
        note: 'Upload using multipart/form-data POST with the provided fields',
        security: 'MinIO will enforce file size, MIME type, and filename constraints'
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error generating secure presigned POST policy',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Get presigned URL for file upload (PUT method - VULNERABLE)
 * @deprecated Use /presigned-post-policy instead for security
 */
router.post('/presigned-upload-url', async (req: Request, res: Response) => {
  try {
    const { objectName } = req.body;

    if (!objectName) {
      return res.status(400).json({
        success: false,
        message: 'objectName is required',
      });
    }

    // Generate upload ID for tracking
    const uploadId = `${objectName}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    const presignedUrl = await getSharedMinioService().getPresignedUploadUrl(
      objectName,
      3600, // 1 hour
    );

    return res.json({
      success: true,
      presignedUrl,
      uploadId,
      objectName,
      type: 'upload',
      expiry: 86400, // 24 hours default
      validation: {
        maxSize: 10 * 1024 * 1024,
        allowedMimeTypes: ['image/jpeg', 'image/png', 'image/gif'],
        allowedExtensions: ['jpg', 'jpeg', 'png', 'gif'],
        contentType: 'application/octet-stream'
      },
      instructions: {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream'
        },
        note: 'Upload the file using PUT method to the presigned URL'
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error generating presigned upload URL',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Check if file exists (alternative way to verify upload completion)
 */
router.get('/file-exists/:objectName', async (req: Request, res: Response) => {
  try {
    const minioService = new MinioService();
    const { objectName } = req.params;
    
    const exists = await minioService.checkFileExists(objectName);
    
    return res.json({
      success: true,
      objectName,
      exists,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error checking file existence',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Delete a file
 */
router.delete('/files/:objectName', async (req: Request, res: Response) => {
  try {
    const minioService = new MinioService();
    const { objectName } = req.params;
    const result = await minioService.deleteFile(objectName);

    return res.json({
      success: true,
      message: result,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error deleting file',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Validate file content against declared type
 */
router.post('/validate/:objectName', async (req: Request, res: Response) => {
  try {
    const { objectName } = req.params;
    const fullObjectPath = `contract-123e4567-e89b-12d3-a456-426614174000/${objectName}`;
    const { expectedMimeType } = req.body;
    
    if (!expectedMimeType) {
      return res.status(400).json({
        success: false,
        message: 'expectedMimeType is required'
      });
    }
    
    const validation = await getSharedMinioService().validateFileContent(fullObjectPath, expectedMimeType);
    
    return res.json({
      success: true,
      validation: {
        objectName,
        isValid: validation.isValid,
        declaredMimeType: validation.declaredMimeType,
        detectedMimeType: validation.detectedMimeType,
        fileSignature: validation.fileSignature,
        error: validation.error,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error validating file content',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Post-upload validation endpoint (comprehensive)
 */
router.post('/post-upload-validation/:objectName', async (req: Request, res: Response) => {
  try {
    const { objectName } = req.params;
    const { expectedMimeType, contractId } = req.body;
    
    // Get file metadata
    const metadata = await getSharedMinioService().getFileMetadata(objectName);
    
    if (!metadata.exists) {
      return res.status(404).json({
        success: false,
        message: 'File not found',
        objectName
      });
    }
    
    // Validate file content if expected MIME type is provided
    let contentValidation = null;
    if (expectedMimeType) {
      contentValidation = await getSharedMinioService().validateFileContent(objectName, expectedMimeType);
    }
    
    // Prepare comprehensive response
    const response = {
      success: true,
      validation: {
        objectName,
        contractId: contractId || 'unknown',
        timestamp: new Date().toISOString(),
        metadata: {
          contentType: metadata.contentType,
          size: metadata.size,
          etag: metadata.etag,
          lastModified: metadata.lastModified,
          userMetadata: metadata.userMetadata
        },
        contentValidation: contentValidation ? {
          isValid: contentValidation.isValid,
          declaredMimeType: contentValidation.declaredMimeType,
          detectedMimeType: contentValidation.detectedMimeType,
          fileSignature: contentValidation.fileSignature,
          error: contentValidation.error
        } : null,
        recommendations: {
          databaseRecord: {
            objectName,
            originalFileName: objectName.split('/').pop(),
            contractId: contractId || 'unknown',
            bucketName: 'contracts',
            fileSize: metadata.size,
            declaredMimeType: metadata.contentType,
            actualMimeType: contentValidation?.detectedMimeType,
            etag: metadata.etag,
            uploadDate: metadata.lastModified,
            validationStatus: contentValidation ? (contentValidation.isValid ? 'valid' : 'invalid') : 'pending'
          }
        }
      }
    };
    
    // If content validation failed, add warning
    if (contentValidation && !contentValidation.isValid) {
      (response.validation as any).warning = 'File content does not match declared type';
      (response.validation as any).action = 'Consider removing the file or updating the database record';
    }
    
    return res.json(response);
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error during post-upload validation',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export default router;
