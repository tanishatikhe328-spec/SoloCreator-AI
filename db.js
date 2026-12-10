
const mysql = require("mysql2/promise");

if (!process.env.DB_HOST || !process.env.DB_USER ||
    !process.env.DB_NAME || !process.env.DB_PASSWORD) {
  console.error("Database environment variables are missing.");
}

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 0,
  charset: "utf8mb4"
});

module.exports = pool;
