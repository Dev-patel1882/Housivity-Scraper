const puppeteer = require('puppeteer');

const BASE_URL = 'https://housivity.com';

// Block only heavy binary assets — images and media are the bandwidth hogs.
// CSS/fonts/scripts must stay on so React/Next.js renders the DOM correctly.
const BLOCK_TYPES = new Set(['image', 'media', 'ping']);

// Block on a page for maximum speed
async function enableFastMode(page) {
  await page.setRequestInterception(true);
  page.on('request', req => {
    if (BLOCK_TYPES.has(req.resourceType())) {
      req.abort();
    } else {
      req.continue();
    }
  });
}

function buildListingUrl(type) {
  const cfg = {
    buy:        { path: 'buy-flats-in-gandhinagar-for-sale',    type: 1, service: 1 },
    rent:       { path: 'rent-flats-in-gandhinagar',            type: 2, service: 2 },
    commercial: { path: 'commercial-properties-in-gandhinagar', type: 3, service: 1 },
    plots:      { path: 'plots-land-in-gandhinagar',            type: 4, service: 1 },
  }[type] || { path: 'buy-flats-in-gandhinagar-for-sale', type: 1, service: 1 };
  return `${BASE_URL}/properties/${cfg.path}?type=${cfg.type}&serviceType=${cfg.service}&cityId=65a7d58f85420585d40a19a7`;
}

const BADGE_WORDS = [
  'featured', 'ready to move', 'sample house ready', 'under construction',
  'iconic', 'limelight', 'newly launched', 'coming soon', 'sold out',
  'in limelight', 'premium', 'exclusive',
];

const PROMO_KEYWORDS = [
  'discount', 'offer available', 'limited time', 'hurry', 'exclusive deal',
  'benefits reserved', 'festive', 'clients at', 'booking only', 'book now',
  'special price', 'early bird', 'flat off', '% off', 'offer valid',
];

function isPromoLine(line) {
  const letters = line.replace(/[^a-zA-Z]/g, '');
  if (!letters.length) return false;
  // All-caps marketing lines
  if (letters.replace(/[^A-Z]/g, '').length / letters.length > 0.75 && line.length > 8) return true;
  // Long lines are always marketing copy, not property names
  if (line.length > 80) return true;
  // Mixed-case marketing sentences with known keywords
  const low = line.toLowerCase();
  return PROMO_KEYWORDS.some(k => low.includes(k));
}

function parseCardText(rawText) {
  const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  let title = '', developer = '', config = '', location = '',
      price = '', area = '', status = '', possession = '';
  let titleFound = false;

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const lLow = l.toLowerCase();

    if (['price', 'size', 'project status', 'project area', 'avg. price',
         'developer', 'view contact', 'whatsapp', 'project usps',
         'possession starts', 'possession date'].includes(lLow)) continue;

    if (!titleFound) {
      if (BADGE_WORDS.some(b => lLow.startsWith(b))) continue;
      if (isPromoLine(l)) continue;
      if (l.length >= 3 && !l.startsWith('₹')) {
        title = l; titleFound = true; continue;
      }
    }

    if (!developer && lLow.startsWith('by ')) {
      developer = l.slice(3).trim(); continue;
    }

    if (!config && /\d.*\s+bhk/i.test(l)) {
      const m = l.match(/^([\d,\s]+BHK[^₹]*?)(?:for\s+(?:sale|rent)|$)/i);
      config = m ? m[1].replace(/Flat|Apartment|Villa|Plot|House|Shop/gi, '').trim() : l.split('for')[0].trim();
      const locM = l.match(/for\s+(?:sale|rent)\s+in\s+([^,]+)/i);
      if (locM && !location) location = locM[1].trim();
      continue;
    }

    if (!price && l.startsWith('₹') && !/SqYd|SqFt|Sq\.Ft/i.test(l)) {
      price = l; continue;
    }

    if (!area && /\d+[\d,.\s\-]*\s*(sqyd|sqft|sq\.ft|sq\.yd|sq ft|sq yd)/i.test(l)) {
      area = l; continue;
    }

    if (!possession && /^[A-Za-z]+,\s*\d{4}$/.test(l)) {
      possession = l; continue;
    }

    if (!status && /ready to move|under construction|upcoming|completed/i.test(l)) {
      const next = (lines[i + 1] || '').toLowerCase();
      if (next.includes('status') || next.includes('possession')) status = l;
    }
  }

  if (!status && possession) {
    const year = parseInt(possession.match(/\d{4}/)?.[0] || '0', 10);
    status = year <= 2026 ? 'Ready to Move' : 'Under Construction';
  }

  return {
    title:      title     || 'N/A',
    developer:  developer || 'N/A',
    config:     config.replace(/\s+/g, ' ').trim() || 'N/A',
    location:   location  || 'N/A',
    price:      price     || 'N/A',
    area:       area      || 'N/A',
    status:     status    || 'N/A',
    possession: possession || '',
  };
}

// Homepage link scrape — uses fast mode (blocks images/css/fonts)
async function scrapeHomepageLinks(browser, type) {
  const homeUrl = `${BASE_URL}/gandhinagar/${type}`;
  const page = await browser.newPage();
  try {
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    await page.setViewport({ width: 1440, height: 900 });
    await enableFastMode(page);

    console.log(`[Scraper] Homepage links (fast mode): ${homeUrl}`);

    const waitStrategies = ['domcontentloaded', 'networkidle2'];
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const waitUntil = waitStrategies[attempt - 1];
        const waitMs   = attempt === 1 ? 3000 : 4000;
        await page.goto(homeUrl, { waitUntil, timeout: 20000 });
        await new Promise(r => setTimeout(r, waitMs));
        const links = await page.evaluate((base) => {
          const map = {};
          document.querySelectorAll('a[href*="-pid-"]').forEach(a => {
            const slug = a.href.replace(base, '').split('?')[0];
            const m = slug.match(/\/(buy|rent)-(.+?)-by-(.+?)-in-(.+?)-pid-/);
            if (m) map[m[2].replace(/-/g, ' ').toLowerCase()] = a.href;
          });
          return map;
        }, BASE_URL);
        if (Object.keys(links).length > 0) {
          console.log(`[Scraper] Got ${Object.keys(links).length} links`);
          return links;
        }
        console.log(`[Scraper] Attempt ${attempt} returned 0 links — retrying`);
      } catch (e) {
        console.log(`[Scraper] Homepage attempt ${attempt} failed: ${e.message}`);
        if (attempt < 2) await new Promise(r => setTimeout(r, 2000));
      }
    }
    console.log('[Scraper] Could not get homepage links — continuing without');
    return {};
  } finally {
    await page.close().catch(() => {});
  }
}

async function scrapeProperties(options = {}) {
  const { type = 'buy', maxPages = 3 } = options;
  const startTime = Date.now();

  const browser = await puppeteer.launch({
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-default-apps',
      '--mute-audio',
      '--no-first-run',
    ],
  });

  const allProperties = [];

  try {
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    await page.setViewport({ width: 1440, height: 900 });

    // Enable fast mode: block images, CSS, fonts — JS must stay on for React to render
    await enableFastMode(page);

    // Phase 1: homepage links (fast mode — blocks images/css/fonts)
    const linkMap = await scrapeHomepageLinks(browser, type);

    // Phase 2: listing page
    const listingUrl = buildListingUrl(type);
    console.log(`[Scraper] Listing page (fast mode): ${listingUrl}`);
    // domcontentloaded is faster; we then wait explicitly for cards to appear
    await page.goto(listingUrl, { waitUntil: 'domcontentloaded', timeout: 25000 });
    try {
      await page.waitForSelector('[class*="hoverOnContentCarouselCard"]', { timeout: 12000 });
      console.log('[Scraper] Cards detected');
      await new Promise(r => setTimeout(r, 1500));
    } catch (_) {
      console.log('[Scraper] Cards not found — waiting 5s fallback');
      await new Promise(r => setTimeout(r, 5000));
    }

    console.log(`[Scraper] Homepage links: ${Object.keys(linkMap).length} | Time so far: ${((Date.now() - startTime) / 1000).toFixed(1)}s`);

    for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
      console.log(`[Scraper] Scraping page ${pageNum}...`);

      // Fast scroll: smaller steps, shorter delays (no images to wait for)
      await page.evaluate(async () => {
        for (let i = 0; i < 6; i++) {
          window.scrollBy(0, 600);
          await new Promise(r => setTimeout(r, 250));
        }
        window.scrollTo(0, 0);
      });
      await new Promise(r => setTimeout(r, 800));

      const pageData = await page.evaluate(() => {
        const SELECTORS = [
          '[class*="hoverOnContentCarouselCard"]',
          '[class*="PropertyCard"]',
          '[class*="property_card"]',
          '[class*="projectCard"]',
        ];
        let cards = [];
        for (const sel of SELECTORS) {
          const found = document.querySelectorAll(sel);
          if (found.length > 2) { cards = Array.from(found); break; }
        }
        return cards.map(c => {
          // Try to grab the image from the sibling image-carousel wrapper
          let imageUrl = '';
          const parent = c.closest('[class*="carousel"], [class*="Card"], [class*="card"], article, li') || c.parentElement;
          if (parent) {
            const img = parent.querySelector('[class*="hoverOnImageCarouselCard"] img, [class*="imageCard"] img, [class*="property-image"] img, img[src*="housivity"], img[src*="_next/image"]');
            if (img) imageUrl = img.src || img.getAttribute('data-src') || '';
          }
          if (!imageUrl) {
            // Fallback: any img in the broader card container
            const anyImg = c.closest('li, article, [class*="projectCard"], [class*="PropertyCard"]')?.querySelector('img');
            if (anyImg) imageUrl = anyImg.src || anyImg.getAttribute('data-src') || '';
          }
          return { text: c.innerText || '', imageUrl };
        }).filter(c => c.text.length > 15);
      });

      console.log(`[Scraper] Page ${pageNum}: ${pageData.length} cards`);

      for (const { text, imageUrl } of pageData) {
        const parsed = parseCardText(text);
        if (parsed.title === 'N/A' || parsed.title.length < 3) continue;
        const key = parsed.title.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
        const link = linkMap[key] ||
          Object.entries(linkMap).find(([k]) =>
            k.includes(key.split(' ')[0]) && k.includes(key.split(' ').slice(-1)[0])
          )?.[1] || '';
        allProperties.push({ ...parsed, link, image_url: imageUrl || '' });
      }

      if (pageNum < maxPages) {
        const moved = await page.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('button, [role="button"]'))
            .filter(b => /next|load more/i.test(b.textContent) && !b.disabled);
          if (btns.length) { btns[0].click(); return 'next'; }
          window.scrollTo(0, document.body.scrollHeight);
          return 'scroll';
        });
        await new Promise(r => setTimeout(r, 3000));
        console.log(`[Scraper] Pagination: ${moved}`);
      }
    }

  } finally {
    await browser.close();
  }

  const seen = new Set();
  const unique = allProperties.filter(p => {
    const k = `${p.title}|${p.developer}`;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });

  console.log(`[Scraper] Done. ${unique.length} properties in ${((Date.now() - startTime) / 1000).toFixed(1)}s`);

  return unique.map((p, i) => ({
    id: i + 1,
    title: p.title, price: p.price, location: p.location,
    config: p.config, area: p.area, status: p.status,
    possession: p.possession, developer: p.developer,
    link: p.link, image_url: p.image_url || '',
    scrape_type: type,
  }));
}

module.exports = { scrapeProperties };
