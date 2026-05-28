// backend/server.js
require("dotenv").config();
const express   = require("express");
const cors      = require("cors");
const path      = require("path");
const rateLimit = require("express-rate-limit");

const chatRouter = require("./routes/chat");

const app  = express();
const PORT = process.env.PORT || 3001;

// ── Middleware ────────────────────────────────────────────────
app.use(cors({
  origin: process.env.FRONTEND_ORIGIN || "*",
  methods: ["GET", "POST", "DELETE"]
}));
app.use(express.json({ limit: "50kb" }));

// Rate limiting — 15 requests per minute per IP (matches Gemini free tier)
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max:      15,
  standardHeaders: true,
  legacyHeaders:   false,
  message: { error: "Too many requests. Please wait a moment and try again." }
});
app.use("/api/chat", limiter);

// ── API Routes ────────────────────────────────────────────────
app.use("/api/chat", chatRouter);

// ── Health Check ──────────────────────────────────────────────
app.get("/api/health", (_, res) => res.json({ status: "ok", model: process.env.GEMINI_MODEL }));

// ── Serve Frontend ────────────────────────────────────────────
// In production, Express serves the frontend statically
app.use(express.static(path.join(__dirname, "../frontend")));
app.get("*", (_, res) =>
  res.sendFile(path.join(__dirname, "../frontend/index.html"))
);

// ── Start ─────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`✅ NyayaBot backend running at http://localhost:${PORT}`);
  console.log(`   DB mode: ${process.env.USE_SQLITE === "true" ? "SQLite" : "PostgreSQL"}`);
  console.log(`   Model:   ${process.env.GEMINI_MODEL || "gemini-2.5-flash"}`);
});
