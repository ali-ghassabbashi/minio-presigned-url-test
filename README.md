# MinIO Test Backend

A simple TypeScript Express backend application to test MinIO file storage operations.

## Features

- ✅ MinIO connection testing
- ✅ File upload/download
- ✅ File listing and metadata
- ✅ Presigned URL generation
- ✅ File deletion
- ✅ RESTful API endpoints
- ✅ TypeScript support
- ✅ Error handling

## Prerequisites

- Node.js (v16 or higher)
- npm or yarn
- MinIO server running (see infrastructure-management/minio/)

## Installation

1. Navigate to the project directory:

   ```bash
   cd minio-test-backend
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy environment configuration:

   ```bash
   cp env.example .env
   ```

4. Update `.env` file with your MinIO configuration if needed.

## Running the Application

### Development Mode

```bash
npm run dev
```

### Production Mode

```bash
npm run build
npm start
```

### Watch Mode (auto-restart on changes)

```bash
npm run watch
```

## API Endpoints

### Health Check

- `GET /health` - Check if the server is running

### MinIO Operations

- `GET /api/minio/test-connection` - Test MinIO connection
- `POST /api/minio/initialize` - Initialize MinIO (create bucket)
- `POST /api/minio/upload` - Upload a file (multipart/form-data)
- `GET /api/minio/files` - List all files
- `GET /api/minio/files/:objectName` - Get file information
- `GET /api/minio/download/:objectName` - Download a file
- `GET /api/minio/presigned-url/:objectName` - Get presigned URL
- `DELETE /api/minio/files/:objectName` - Delete a file

## Testing with cURL

### Test Connection

```bash
curl http://localhost:3000/api/minio/test-connection
```

### Upload a File

```bash
curl -X POST -F "file=@/path/to/your/file.txt" http://localhost:3000/api/minio/upload
```

### List Files

```bash
curl http://localhost:3000/api/minio/files
```

### Download a File

```bash
curl -O http://localhost:3000/api/minio/download/your-file-name
```

### Get Presigned URL

```bash
curl http://localhost:3000/api/minio/presigned-url/your-file-name
```

### Delete a File

```bash
curl -X DELETE http://localhost:3000/api/minio/files/your-file-name
```

## Environment Variables

| Variable            | Description           | Default       |
| ------------------- | --------------------- | ------------- |
| `PORT`              | Server port           | `3000`        |
| `NODE_ENV`          | Environment           | `development` |
| `MINIO_ENDPOINT`    | MinIO server endpoint | `localhost`   |
| `MINIO_PORT`        | MinIO server port     | `9100`        |
| `MINIO_USE_SSL`     | Use SSL connection    | `false`       |
| `MINIO_ACCESS_KEY`  | MinIO access key      | `minioadmin`  |
| `MINIO_SECRET_KEY`  | MinIO secret key      | `minioadmin`  |
| `MINIO_BUCKET_NAME` | Default bucket name   | `test-bucket` |

## MinIO Server Setup

Make sure your MinIO server is running. You can use the provided docker-compose configuration:

```bash
cd infrastructure-management/minio
docker-compose up -d
```

The MinIO server will be available at:

- API: http://localhost:9100
- Console: http://localhost:9101

## Project Structure

```
minio-test-backend/
├── src/
│   ├── services/
│   │   └── minio.service.ts    # MinIO service class
│   ├── routes/
│   │   └── minio.routes.ts     # API routes
│   └── index.ts                # Main application file
├── package.json
├── tsconfig.json
├── env.example
└── README.md
```

## Error Handling

The application includes comprehensive error handling for:

- MinIO connection issues
- File upload/download errors
- Invalid file operations
- Network timeouts
- Authentication failures

All errors are returned in a consistent JSON format:

```json
{
  "success": false,
  "message": "Error description",
  "error": "Detailed error message"
}
```

## Development

### Adding New Features

1. Add new methods to `MinioService` class
2. Create corresponding routes in `minio.routes.ts`
3. Update this README with new endpoints

### Debugging

Enable debug logging by setting `NODE_ENV=development` in your `.env` file.

## License

MIT
