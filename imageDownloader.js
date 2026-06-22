const axios = require('axios');
const fs    = require('fs');
const path  = require('path');
const https = require('https');

const IMAGES_DIR = path.join(__dirname, 'public', 'property-images');

// Decode a Next.js /_next/image?url=... proxy URL back to the real CDN URL
function resolveImageUrl(src) {
  if (!src) return '';
  try {
    if (src.includes('/_next/image')) {
      const u = new URL(src, 'https://housivity.com');
      const encoded = u.searchParams.get('url');
      if (encoded) return decodeURIComponent(encoded);
    }
  } catch (_) {}
  return src;
}

// Slugify a URL into a safe filename
function urlToFilename(url) {
  const u = new URL(url);
  const ext = path.extname(u.pathname).split('?')[0] || '.jpg';
  const slug = u.pathname
    .replace(/^\//, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(-80);
  return slug + ext;
}

// Download an image to public/property-images/ and return the local web path.
// Returns '' on failure. Skips if already downloaded.
async function downloadImage(rawSrc) {
  if (!rawSrc) return '';

  const cdnUrl = resolveImageUrl(rawSrc);
  if (!cdnUrl || !cdnUrl.startsWith('http')) return '';

  try {
    const filename = urlToFilename(cdnUrl);
    const localPath = path.join(IMAGES_DIR, filename);
    const webPath   = `/property-images/${filename}`;

    if (fs.existsSync(localPath)) return webPath;   // already on disk

    const response = await axios.get(cdnUrl, {
      responseType: 'arraybuffer',
      timeout: 15000,
      httpsAgent: new https.Agent({ rejectUnauthorized: false }),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; PropertyScraper/1.0)',
        'Referer':    'https://housivity.com/',
      },
    });

    fs.writeFileSync(localPath, response.data);
    return webPath;
  } catch (err) {
    console.warn(`[ImageDL] Failed ${cdnUrl.slice(0, 60)}: ${err.message}`);
    return '';
  }
}

module.exports = { downloadImage, resolveImageUrl };
