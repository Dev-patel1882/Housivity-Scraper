module.exports = {
  db: {
    host:     process.env.DB_HOST     || 'localhost',
    user:     process.env.DB_USER     || 'root',
    password: process.env.DB_PASS     || 'root',
    database: process.env.DB_NAME     || 'housivity_scraper',
    port:     process.env.DB_PORT     || 3306,
  },
  server: {
    port: 3000,
  },
};
