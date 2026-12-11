
const mysql = require("mysql2/promise");

const isProduction = process.env.NODE_ENV === "production";

const pool = mysql.createPool({
  host: process.env.DB_HOST || (isProduction ? undefined : "localhost"),
  port: Number(process.env.DB_PORT || (isProduction ? 3000: 3306)),
  user: process.env.DB_USER || (isProduction ? undefined : "root"),
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "solocreator",

  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 0,
  charset: "utf8mb4",

  ...(process.env.DB_SSL === "true" && {
    ssl: {
      minVersion: "TLSv1.2"
    }
  })
});

module.exports = pool;
