const mysql  = require('mysql2/promise');
const config = require('./config');

let pool = null;

function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host:             config.db.host,
      user:             config.db.user,
      password:         config.db.password,
      database:         config.db.database,
      port:             config.db.port,
      waitForConnections: true,
      connectionLimit:  10,
      timezone:         '+00:00',
    });
  }
  return pool;
}

// Create database + table on first run
async function initDB() {
  // Connect without specifying a database so we can CREATE it
  const bootstrap = mysql.createPool({
    host:     config.db.host,
    user:     config.db.user,
    password: config.db.password,
    port:     config.db.port,
    connectionLimit: 2,
  });

  const conn = await bootstrap.getConnection();
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.db.database}\`
       CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await conn.query(`USE \`${config.db.database}\``);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS properties (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        property_key VARCHAR(250)  NOT NULL COMMENT 'title||developer slug — dedup key',
        title        VARCHAR(255),
        price        VARCHAR(100),
        location     VARCHAR(255),
        config       VARCHAR(100),
        area         VARCHAR(150),
        status       VARCHAR(100),
        possession   VARCHAR(60),
        developer    VARCHAR(255),
        link         TEXT,
        image_url    TEXT          COMMENT 'CDN URL from housivity',
        image_local  VARCHAR(300)  COMMENT 'local path under public/',
        scrape_type  VARCHAR(50)   DEFAULT 'buy',
        created_at   TIMESTAMP     DEFAULT CURRENT_TIMESTAMP,
        updated_at   TIMESTAMP     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uk_prop_key (property_key)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    console.log(`[DB] Ready — database: ${config.db.database}`);
  } finally {
    conn.release();
    await bootstrap.end();
  }
}

// Slugify title+developer into a stable unique key
function makeKey(title, developer) {
  return (String(title) + '||' + String(developer))
    .toLowerCase()
    .replace(/[^\w|]/g, '-')
    .replace(/-{2,}/g, '-')
    .slice(0, 240);
}

// INSERT or UPDATE if already exists
async function upsertProperty(prop) {
  const key = makeKey(prop.title, prop.developer);
  const sql = `
    INSERT INTO properties
      (property_key, title, price, location, config, area, status,
       possession, developer, link, image_url, image_local, scrape_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      title       = VALUES(title),
      price       = VALUES(price),
      location    = VALUES(location),
      config      = VALUES(config),
      area        = VALUES(area),
      status      = VALUES(status),
      possession  = VALUES(possession),
      developer   = VALUES(developer),
      link        = IF(VALUES(link)        <> '', VALUES(link),        link),
      image_url   = IF(VALUES(image_url)   <> '', VALUES(image_url),   image_url),
      image_local = IF(VALUES(image_local) <> '', VALUES(image_local), image_local),
      scrape_type = VALUES(scrape_type),
      updated_at  = CURRENT_TIMESTAMP
  `;
  const vals = [
    key,
    prop.title      || '',
    prop.price      || '',
    prop.location   || '',
    prop.config     || '',
    prop.area       || '',
    prop.status     || '',
    prop.possession || '',
    prop.developer  || '',
    prop.link       || '',
    prop.image_url  || '',
    prop.image_local|| '',
    prop.scrape_type|| 'buy',
  ];
  const [result] = await getPool().execute(sql, vals);
  // affectedRows=1 → new insert, affectedRows=2 → update
  return { key, inserted: result.affectedRows === 1, updated: result.affectedRows === 2 };
}

// Write local image path back to row after background download
async function updateImageLocal(propertyKey, localPath) {
  await getPool().execute(
    'UPDATE properties SET image_local = ? WHERE property_key = ?',
    [localPath, propertyKey]
  );
}

// Fetch everything for the API
async function getAllProperties() {
  const [rows] = await getPool().execute(
    'SELECT * FROM properties ORDER BY updated_at DESC'
  );
  return rows;
}

// Dashboard counts
async function getStats() {
  const [[s]] = await getPool().execute(`
    SELECT
      COUNT(*)                                                        AS total,
      SUM(status REGEXP 'ready|move')                                 AS ready,
      SUM(status REGEXP 'under|construct')                            AS under_const,
      SUM(image_local <> '' AND image_local IS NOT NULL)              AS with_image,
      DATE_FORMAT(MAX(updated_at), '%d %b %Y %H:%i')                  AS last_updated
    FROM properties
  `);
  return s;
}

module.exports = { initDB, upsertProperty, updateImageLocal, getAllProperties, getStats, makeKey };
