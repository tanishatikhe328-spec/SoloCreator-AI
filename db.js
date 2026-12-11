const mysql = require("mysql2/promise");

const isProduction = process.env.NODE_ENV === "production";

// Check required database settings on Vercel
if (isProduction) {
  const required = [
    "DB_HOST",
    "DB_PORT",
    "DB_USER",
    "DB_PASSWORD",
    "DB_NAME"
  ];

  const missing = required.filter(key => !process.env[key]);

  if (missing.length > 0) {
    throw new Error(
      `Missing database environment variables: ${missing.join(", ")}`
    );
  }
}

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || (isProduction ? 4000 : 3306)),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "solocreator",

  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 0,
  charset: "utf8mb4",

  ssl: isProduction
    ? { minVersion: "TLSv1.2" }
    : (process.env.DB_SSL === "true"
        ? { minVersion: "TLSv1.2" }
        : undefined)
});

module.exports = pool;
