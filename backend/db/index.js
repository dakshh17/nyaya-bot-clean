// backend/db/index.js
// Supports both PostgreSQL and SQLite depending on USE_SQLITE env var
require("dotenv").config();
const path = require("path");

if (process.env.USE_SQLITE === "true") {
  // ── SQLite (zero-setup, single file DB) ──────────────────
  const Database = require("better-sqlite3");
  const db = new Database(path.join(__dirname, "nyayabot.db"));

  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id         TEXT PRIMARY KEY,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      role       TEXT NOT NULL CHECK (role IN ('user', 'model')),
      content    TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_messages_session
      ON messages(session_id, created_at);
  `);

  // Wrap SQLite in a pg-compatible async interface so routes work identically
  module.exports = {
    query: (sql, params = []) => {
      const stmt = db.prepare(sql);
      if (/^\s*(insert|update|delete|create|drop)/i.test(sql)) {
        const info = stmt.run(...params);
        return Promise.resolve({ rows: [], rowCount: info.changes });
      }
      const rows = stmt.all(...params);
      return Promise.resolve({ rows });
    }
  };

} else {
  // ── PostgreSQL ────────────────────────────────────────────
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  module.exports = { query: (sql, params) => pool.query(sql, params) };
}
