const express  = require('express');
const cors     = require('cors');
const path     = require('path');

const { scrapeProperties }           = require('./scraper');
const { initDB, upsertProperty, getAllProperties, getStats } = require('./db');
const { downloadImage }              = require('./imageDownloader');
const { updateImageLocal }           = require('./db');
const config = require('./config');

const app  = express();
const PORT = config.server.port || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// In-memory scrape state
let cache = {
  data:        [],
  lastFetched: null,
  isRunning:   false,
};

// Background-download images for a batch of scraped properties (non-blocking)
async function backgroundDownloadImages(properties) {
  for (const prop of properties) {
    if (!prop.image_url) continue;
    try {
      const localPath = await downloadImage(prop.image_url);
      if (localPath) {
        const { makeKey } = require('./db');
        await updateImageLocal(makeKey(prop.title, prop.developer), localPath);
        // patch cache entry so the next API response has the local path
        const cached = cache.data.find(c => c.title === prop.title && c.developer === prop.developer);
        if (cached) cached.image_local = localPath;
      }
    } catch (e) {
      // silent — images are best-effort
    }
  }
  console.log('[Server] Background image download complete');
}

// ──────────────────────────────────────────────
// GET /api/properties — live scrape (with DB save)
// ──────────────────────────────────────────────
app.get('/api/properties', async (req, res) => {
  try {
    const { type = 'buy', city = 'gandhinagar', pages = 2, fresh = 'false' } = req.query;

    if (cache.isRunning) {
      return res.json({
        success: false,
        message: 'Scraping already in progress.',
        properties: cache.data,
      });
    }

    cache.isRunning = true;
    console.log(`[Server] Scraping — type=${type} city=${city} pages=${pages}`);

    const data = await scrapeProperties({
      type,
      city,
      maxPages: parseInt(pages, 10),
    });

    // Upsert each property to MySQL
    let newCount = 0, updatedCount = 0;
    const withKeys = [];
    for (const prop of data) {
      try {
        const result = await upsertProperty({ ...prop, scrape_type: type });
        if (result.inserted) newCount++;
        else if (result.updated) updatedCount++;
        withKeys.push({ ...prop, _key: result.key });
      } catch (dbErr) {
        console.warn('[DB] upsert error:', dbErr.message);
        withKeys.push({ ...prop, _key: '' });
      }
    }

    console.log(`[DB] ${newCount} new, ${updatedCount} updated`);

    cache.data        = data;
    cache.lastFetched = Date.now();
    cache.isRunning   = false;

    // Kick off image downloads in the background — don't block the response
    backgroundDownloadImages(withKeys).catch(console.error);

    res.json({
      success: true,
      source: 'scrape',
      count: data.length,
      newCount,
      updatedCount,
      cachedAt: cache.lastFetched,
      properties: data,
    });
  } catch (err) {
    cache.isRunning = false;
    console.error('[Server] Scrape error:', err.message);
    res.status(500).json({ success: false, error: err.message, properties: [] });
  }
});

// ──────────────────────────────────────────────
// GET /api/db/properties — load everything from DB
// ──────────────────────────────────────────────
app.get('/api/db/properties', async (req, res) => {
  try {
    const rows = await getAllProperties();
    res.json({ success: true, count: rows.length, properties: rows });
  } catch (err) {
    console.error('[DB] getAllProperties error:', err.message);
    res.status(500).json({ success: false, error: err.message, properties: [] });
  }
});

// ──────────────────────────────────────────────
// GET /api/db/stats — dashboard stats from DB
// ──────────────────────────────────────────────
app.get('/api/db/stats', async (req, res) => {
  try {
    const stats = await getStats();
    res.json({ success: true, stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ──────────────────────────────────────────────
// GET /api/status
// ──────────────────────────────────────────────
app.get('/api/status', (req, res) => {
  res.json({
    isRunning:   cache.isRunning,
    cachedCount: cache.data.length,
    lastFetched: cache.lastFetched,
  });
});

// ──────────────────────────────────────────────
// Boot
// ──────────────────────────────────────────────
initDB()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`\n🏠 Housivity Scraper → http://localhost:${PORT}\n`);
    });
  })
  .catch(err => {
    console.error('[DB] initDB failed — starting without DB:', err.message);
    app.listen(PORT, () => {
      console.log(`\n🏠 Housivity Scraper (no DB) → http://localhost:${PORT}\n`);
    });
  });
