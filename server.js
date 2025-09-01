const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const crypto = require('crypto');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Create/Connect to SQLite database
const dbPath = path.join(__dirname, 'licenses.db');
const db = new sqlite3.Database(dbPath);

// Initialize database table
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS licenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    license_key TEXT UNIQUE NOT NULL,
    device_id TEXT,
    device_name TEXT,
    activation_date DATETIME,
    last_validation DATETIME,
    status TEXT DEFAULT 'active',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

    // Function to generate a new license key
  function generateLicenseKey() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let key = 'BATCH-';
    for (let i = 0; i < 4; i++) key += chars.charAt(Math.floor(Math.random() * chars.length));
    key += '-';
    for (let i = 0; i < 4; i++) key += chars.charAt(Math.floor(Math.random() * chars.length));
    key += '-';
    for (let i = 0; i < 3; i++) key += chars.charAt(Math.floor(Math.random() * chars.length));
    return key;
  }

  // API to generate new license
  app.get('/api/generate-license', (req, res) => {
    const newKey = generateLicenseKey();

    db.run(`INSERT INTO licenses (license_key, status) VALUES (?, 'active')`, [newKey], function (err) {
      if (err) {
        console.error('❌ Error inserting new license:', err);
        return res.status(500).json({ success: false, message: 'Failed to create license' });
      }
      res.json({ success: true, licenseKey: newKey });
    });
  });

// Generate device-friendly name from device info
function generateDeviceName(deviceInfo) {
  const platform = deviceInfo.platform || 'Unknown';
  const screen = deviceInfo.screen || 'Unknown';
  const deviceType = platform.includes('Mobile') || platform.includes('Android') || platform.includes('iPhone') ? 'Mobile' : 'Desktop';
  return `${deviceType} - ${platform} (${screen})`;
}

// Validate license key format
function isValidLicenseKey(key) {
  return /^BATCH-[A-Z0-9]{4}-[0-9]{4}-[0-9]{3}$/.test(key);
}

// API Routes

// 1. Activate License (First time use)
app.post('/api/activate', (req, res) => {
  const { licenseKey, deviceId, deviceInfo } = req.body;

  console.log('🔑 Activation Request:', { licenseKey, deviceId });

  if (!licenseKey || !deviceId) {
    return res.status(400).json({
      success: false,
      message: 'License key and device ID are required'
    });
  }

  if (!isValidLicenseKey(licenseKey)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid license key format'
    });
  }

  // Check if license exists and count current devices
  db.all(`SELECT * FROM licenses WHERE license_key = ?`, [licenseKey], (err, licenses) => {
    if (err) {
      console.error('Database error:', err);
      return res.status(500).json({
        success: false,
        message: 'Server error occurred'
      });
    }

    if (licenses.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'License key not found'
      });
    }

    const firstLicense = licenses[0];
    if (firstLicense.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'License key is suspended or expired'
      });
    }

    // Check if this device is already registered
    const existingDevice = licenses.find(l => l.device_id === deviceId);
    if (existingDevice) {
      return res.json({
        success: true,
        message: 'Device already activated',
        deviceName: existingDevice.device_name
      });
    }

    // Check device limit (allow up to 3 devices per license)
    const activeDevices = licenses.filter(l => l.device_id).length;
    if (activeDevices >= 3) {
      const deviceList = licenses.filter(l => l.device_id).map(l => l.device_name).join(', ');
      return res.status(409).json({
        success: false,
        message: `License limit reached. Already activated on: ${deviceList}. Contact support to transfer devices.`
      });
    }

    // Add new device to license
    const deviceName = generateDeviceName(deviceInfo || {});
    const now = new Date().toISOString();

    db.run(`INSERT INTO licenses (license_key, device_id, device_name, activation_date, last_validation, status) 
            VALUES (?, ?, ?, ?, ?, 'active')`, 
      [licenseKey, deviceId, deviceName, now, now], 
      function(err) {
        if (err) {
          console.error('Activation error:', err);
          return res.status(500).json({
            success: false,
            message: 'Failed to activate device'
          });
        }

        console.log('✅ Device activated successfully');
        res.json({
          success: true,
          message: `Device activated successfully (${activeDevices + 1}/3 devices used)`,
          deviceName: deviceName
        });
      });
  });
});

// 2. Validate License (Regular checks)
app.post('/api/validate', (req, res) => {
  const { licenseKey, deviceId } = req.body;

  console.log('🔍 Validation Request:', { licenseKey, deviceId });

  if (!licenseKey || !deviceId) {
    return res.status(400).json({
      valid: false,
      message: 'License key and device ID are required'
    });
  }

  db.get(`SELECT * FROM licenses WHERE license_key = ? AND device_id = ?`, 
    [licenseKey, deviceId], (err, license) => {
    if (err) {
      console.error('Validation error:', err);
      return res.status(500).json({
        valid: false,
        message: 'Server error occurred'
      });
    }

    if (!license) {
      return res.json({
        valid: false,
        message: 'License not found or device mismatch'
      });
    }

    if (license.status !== 'active') {
      return res.json({
        valid: false,
        message: 'License is suspended or expired'
      });
    }

    // Update last validation time
    db.run(`UPDATE licenses SET last_validation = ? WHERE license_key = ?`, 
      [new Date().toISOString(), licenseKey]);

    console.log('✅ License validated successfully');
    res.json({
      valid: true,
      message: 'License is valid'
    });
  });
});

// 3. Get License Info (For admin/debugging)
app.get('/api/license/:licenseKey', (req, res) => {
  const { licenseKey } = req.params;

  db.get(`SELECT license_key, device_id, device_name, activation_date, last_validation, status 
    FROM licenses WHERE license_key = ?`, [licenseKey], (err, license) => {
    if (err) {
      return res.status(500).json({ error: 'Server error' });
    }

    if (!license) {
      return res.status(404).json({ error: 'License not found' });
    }

    res.json(license);
  });
});

// 4. List All Licenses (For admin)
app.get('/api/licenses', (req, res) => {
  db.all(`SELECT license_key, device_id, device_name, activation_date, last_validation, status 
    FROM licenses ORDER BY created_at DESC`, (err, licenses) => {
    if (err) {
      return res.status(500).json({ error: 'Server error' });
    }
    res.json(licenses);
  });
});

// 5. Cloud Sync - Upload Data
app.post('/api/sync/upload', (req, res) => {
  const { licenseKey, deviceId, data } = req.body;

  if (!licenseKey || !deviceId || !data) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  // Store sync data in database
  db.run(`INSERT OR REPLACE INTO sync_data (license_key, device_id, data, last_sync) 
          VALUES (?, ?, ?, ?)`, 
    [licenseKey, deviceId, JSON.stringify(data), new Date().toISOString()], 
    function(err) {
      if (err) {
        console.error('Sync upload error:', err);
        return res.status(500).json({ error: 'Failed to sync data' });
      }
      res.json({ success: true, message: 'Data synced successfully' });
    });
});

// 6. Cloud Sync - Download Data
app.post('/api/sync/download', (req, res) => {
  const { licenseKey, deviceId } = req.body;

  if (!licenseKey || !deviceId) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  // Get latest sync data for this license (from any device)
  db.get(`SELECT data, last_sync FROM sync_data 
          WHERE license_key = ? 
          ORDER BY last_sync DESC LIMIT 1`, 
    [licenseKey], (err, row) => {
      if (err) {
        console.error('Sync download error:', err);
        return res.status(500).json({ error: 'Failed to get sync data' });
      }

      if (!row) {
        return res.json({ data: null });
      }

      try {
        const data = JSON.parse(row.data);
        res.json({ data: data });
      } catch (parseErr) {
        res.status(500).json({ error: 'Invalid sync data' });
      }
    });
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    message: 'BatchBoss License Server is running'
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 BatchBoss License Server running on port ${PORT}`);
  console.log(`📊 Admin panel: http://localhost:${PORT}/api/licenses`);
  console.log(`❤️  Health check: http://localhost:${PORT}/api/health`);
  console.log(`\n🔑 Demo License Keys:`);
  console.log(`   BATCH-DEMO-2024-001`);
  console.log(`   BATCH-DEMO-2024-002`);
  console.log(`   BATCH-DEMO-2024-003`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down server...');
  db.close((err) => {
    if (err) {
      console.error('Error closing database:', err);
    } else {
      console.log('✅ Database connection closed');
    }
    process.exit(0);
  });
});