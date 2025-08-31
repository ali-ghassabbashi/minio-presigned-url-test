import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import minioRoutes from './routes/minio.routes';
import { MinioService } from './services/minio.service';

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/minio', minioRoutes);

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Welcome to MinIO Test Backend',
    endpoints: {
      health: '/health',
      minio: {
        testConnection: 'GET /api/minio/test-connection',
        initialize: 'POST /api/minio/initialize',
        presignedPostPolicy: 'POST /api/minio/presigned-post-policy (SECURE - RECOMMENDED - Supports contract-based paths)',
        presignedUploadUrl: 'POST /api/minio/presigned-upload-url (VULNERABLE - DEPRECATED)',
        listFiles: 'GET /api/minio/files',
        getFileInfo: 'GET /api/minio/files/:objectName',
        getFileMetadata: 'GET /api/minio/files/:objectName/metadata',
        validateFile: 'POST /api/minio/validate/:objectName',
        postUploadValidation: 'POST /api/minio/post-upload-validation/:objectName',
        download: 'GET /api/minio/download/:objectName',
        presignedDownloadUrl: 'GET /api/minio/presigned-url/:objectName',
        delete: 'DELETE /api/minio/files/:objectName',
      },
    },
  });
});

// Error handling middleware
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err);
  res.status(500).json({
    success: false,
    message: 'Internal server error',
    error: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong',
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Endpoint not found',
    path: req.originalUrl,
  });
});

// Initialize MinIO service and start server
async function startServer() {
  try {
    const minioService = new MinioService();

    // Test MinIO connection on startup
    console.log('Testing MinIO connection...');
    const isConnected = await minioService.testConnection();

    if (isConnected) {
      console.log('✅ MinIO connection successful');
      // Initialize MinIO (create bucket if needed)
      await minioService.initialize();
    } else {
      console.log('❌ MinIO connection failed - server will start but MinIO operations may fail');
    }

    app.listen(PORT, () => {
      console.log(`🚀 Server is running on port ${PORT}`);
      console.log(`📋 API Documentation available at http://localhost:${PORT}`);
      console.log(`🔍 Health check available at http://localhost:${PORT}/health`);
      console.log(`📁 MinIO endpoints available at http://localhost:${PORT}/api/minio`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down server...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n🛑 Shutting down server...');
  process.exit(0);
});

// Start the server
startServer();
