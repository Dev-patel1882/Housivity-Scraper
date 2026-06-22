# Housivity Scraper

A Node.js web scraper for [housivity.com](https://housivity.com) that extracts property listings and displays them in a searchable, filterable DataTable UI. Scraped data is persisted to MySQL and property images are saved locally.

---

## Features

- Scrapes property listings (Buy / Rent / Commercial / Plots)
- Extracts: Title, Price, Location, Config (BHK), Area, Status, Possession, Developer, Link, Image
- MySQL upsert — new properties are inserted, existing ones are updated (no duplicates)
- Property images downloaded locally in the background
- DataTable UI with search, sort, pagination
- Filters: Status, Config/BHK, Location, Developer, Price Range
- Export: CSV, Excel (.xlsx), PDF, JSON, Copy, Print
- Fast mode — images & media blocked during scrape (~3× faster)

---

## Prerequisites

| Requirement | Version |
|-------------|---------|
| Node.js     | v18+    |
| npm         | v9+     |
| MariaDB / MySQL | 10.x+ |

---

## Project Structure

```
housivity-scraper/
├── server.js           # Express API server
├── scraper.js          # Puppeteer scraper logic
├── db.js               # MySQL pool, table init, upsert
├── imageDownloader.js  # Download & save property images
├── config.js           # Database & server config
├── start.sh            # Start server script
├── stop.sh             # Stop server script
├── package.json
└── public/
    ├── index.html          # DataTable UI
    └── property-images/    # Downloaded property images (auto-created)
```

---

## Setup

### 1. Clone / Copy the project

```bash
cd /var/www/html/scaper
```

### 2. Install dependencies

```bash
npm install
```

This installs: `express`, `cors`, `puppeteer`, `mysql2`, `axios`

> Puppeteer will automatically download Chromium on first install (~170 MB).

### 3. Configure database credentials

Edit `config.js`:

```js
module.exports = {
  db: {
    host:     process.env.DB_HOST     || 'localhost',
    user:     process.env.DB_USER     || 'root',
    password: process.env.DB_PASS     || 'root',
    database: process.env.DB_NAME     || 'housivity_scraper',
    port:     process.env.DB_PORT     || 3306,
  },
  server: { port: 3000 },
};
```

Or use environment variables:

```bash
export DB_USER=root
export DB_PASS=yourpassword
```

### 4. MySQL setup

The app **automatically creates** the database and table on first start — no manual SQL needed.

Make sure MySQL / MariaDB is running:

```bash
# Ubuntu / Debian
sudo systemctl start mariadb

# Check status
sudo systemctl status mariadb
```

Verify your credentials work:

```bash
mysql -u root -p
```

### 5. Start the server

```bash
bash start.sh
```

The script will:
- Check if port 3000 is free
- Run `npm install` if `node_modules` is missing
- Start the server in the background
- Confirm it's up at `http://localhost:3000`

### 6. Stop the server

```bash
bash stop.sh
```

---

## Manual Start (without scripts)

```bash
node server.js
```

Server starts at: `http://localhost:3000`

---

## Usage

1. Open `http://localhost:3000` in your browser
2. Select **Property Type** (Buy / Rent / Commercial / Plots)
3. Click **Scrape Now** — browser launches headlessly, data is scraped and saved to MySQL
4. Data loads automatically from DB on every page open
5. Click **Refresh** to force a new scrape

### Filters

Click the **Filters** bar to expand:

- **Status** — All / Ready to Move / Under Construction
- **Config (BHK)** — 1 BHK / 2 BHK / 3 BHK / 4 BHK / 5 BHK / Plot / Villa
- **Location** — dropdown auto-populated from data
- **Developer** — dropdown auto-populated from data
- **Price Range** — type values like `50L`, `1.5Cr`, `2Cr`

### Export

Click **Export** in the table header to download:

| Format | Description |
|--------|-------------|
| CSV    | Comma-separated, UTF-8, opens in Excel |
| Excel  | `.xlsx` spreadsheet |
| PDF    | Landscape A3 PDF |
| JSON   | Pretty-printed JSON array |
| Copy   | Tab-separated copy to clipboard |
| Print  | Browser print view |

> All exports respect active filters — only visible/filtered rows are exported.

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/properties?type=buy&pages=5` | Run scrape, save to DB, return results |
| GET | `/api/db/properties` | Load all saved properties from MySQL |
| GET | `/api/db/stats` | Get DB stats (total, ready, under construction, with images) |
| GET | `/api/status` | Check if scraper is currently running |

### Query Parameters — `/api/properties`

| Param | Default | Description |
|-------|---------|-------------|
| `type` | `buy` | `buy` / `rent` / `commercial` / `plots` |
| `pages` | `5` | Number of listing pages to scrape (1–10) |
| `fresh` | `false` | `true` to force new scrape |

---

## Database

- **Database:** `housivity_scraper` (auto-created)
- **Table:** `properties`

| Column | Type | Description |
|--------|------|-------------|
| `id` | INT AUTO_INCREMENT | Primary key |
| `property_key` | VARCHAR(250) UNIQUE | Dedup key (title \|\| developer slug) |
| `title` | VARCHAR(255) | Property name |
| `price` | VARCHAR(100) | Price string e.g. `₹1.2 Cr` |
| `location` | VARCHAR(255) | Area/locality |
| `config` | VARCHAR(100) | BHK configuration |
| `area` | VARCHAR(150) | Square footage / yards |
| `status` | VARCHAR(100) | Ready to Move / Under Construction |
| `possession` | VARCHAR(60) | Possession date e.g. `Jun, 2026` |
| `developer` | VARCHAR(255) | Builder / developer name |
| `link` | TEXT | Property detail URL |
| `image_url` | TEXT | CDN image URL from Housivity |
| `image_local` | VARCHAR(300) | Local path under `public/property-images/` |
| `scrape_type` | VARCHAR(50) | buy / rent / commercial / plots |
| `created_at` | TIMESTAMP | First scraped at |
| `updated_at` | TIMESTAMP | Last updated at |

---

## Logs

View live server logs:

```bash
tail -f .server.log
```

---

## Troubleshooting

**Port 3000 already in use**
```bash
bash stop.sh
bash start.sh
```

**0 properties scraped**
- The site is JavaScript-rendered — Puppeteer must be able to launch Chromium
- Try increasing wait time or check if the site layout changed
- Check logs: `tail -20 .server.log`

**MySQL connection refused**
```bash
sudo systemctl start mariadb
```

**Puppeteer fails to launch (Linux server)**
```bash
# Install missing Chromium dependencies
sudo apt-get install -y \
  libatk-bridge2.0-0 libdrm2 libxkbcommon0 libxcomposite1 \
  libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2
```

**Images not loading in table**
- Images download in the background after scraping — wait a few seconds then reload
- Check `public/property-images/` directory exists and is writable

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Scraper | [Puppeteer](https://pptr.dev) (headless Chromium) |
| Server | [Express.js](https://expressjs.com) v5 |
| Database | MariaDB / MySQL via [mysql2](https://github.com/sidorares/node-mysql2) |
| HTTP client | [axios](https://axios-http.com) (image downloads) |
| UI | HTML + [DataTables.js](https://datatables.net) + jQuery |
| Fonts | Space Grotesk · DM Sans · JetBrains Mono |
| Export | DataTables Buttons · JSZip · pdfmake |
