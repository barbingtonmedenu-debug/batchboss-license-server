# BatchBoss License Server

Simple license validation server for BatchBoss application.

## Quick Start

1. **Install dependencies:**
   ```bash
   cd server
   npm install
   ```

2. **Start the server:**
   ```bash
   npm start
   ```

3. **For development (auto-restart):**
   ```bash
   npm run dev
   ```

## Demo License Keys

Use these for testing:
- `BATCH-DEMO-2024-001`
- `BATCH-DEMO-2024-002`
- `BATCH-DEMO-2024-003`

## API Endpoints

### Activate License
```bash
POST /api/activate
{
  "licenseKey": "BATCH-DEMO-2024-001",
  "deviceId": "DEV_ABC123",
  "deviceInfo": {
    "platform": "Windows",
    "screen": "1920x1080"
  }
}
```

### Validate License
```bash
POST /api/validate
{
  "licenseKey": "BATCH-DEMO-2024-001",
  "deviceId": "DEV_ABC123"
}
```

### View All Licenses (Admin)
```bash
GET /api/licenses
```

### Health Check
```bash
GET /api/health
```

## Database

Uses SQLite database (`licenses.db`) with this structure:

```sql
CREATE TABLE licenses (
  id INTEGER PRIMARY KEY,
  license_key TEXT UNIQUE,
  device_id TEXT,
  device_name TEXT,
  activation_date DATETIME,
  last_validation DATETIME,
  status TEXT DEFAULT 'active'
);
```

## Deployment

### Local Testing
Server runs on `http://localhost:3001`

### Production Deployment
1. **Heroku/Railway/Vercel**: Upload this folder
2. **VPS**: Use PM2 or similar process manager
3. **Update your app**: Change `SERVER_URL` in your app to your server URL

## Security Notes

This is a basic implementation. For production:
- Add HTTPS
- Add rate limiting
- Add authentication for admin endpoints
- Use environment variables for sensitive data
- Add logging and monitoring