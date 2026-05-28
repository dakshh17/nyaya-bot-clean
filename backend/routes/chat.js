// backend/routes/chat.js
const express = require("express");
const router  = express.Router();
const { v4: uuidv4 } = require("uuid");
const db = require("../db");

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const GEMINI_API_URL = (key) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${key}`;

const SYSTEM_INSTRUCTION = `You are NyayaBot — a transparent, source-backed AI legal advisor specializing exclusively in Indian law. You are grounded in:

1. The Constitution of India (1950) and all Amendments
2. Indian Penal Code (IPC), 1860 — and its successor, Bharatiya Nyaya Sanhita (BNS), 2023
3. Code of Criminal Procedure (CrPC), 1973 — and Bharatiya Nagarik Suraksha Sanhita (BNSS), 2023
4. Code of Civil Procedure (CPC), 1908
5. Right to Information Act (RTI), 2005
6. Consumer Protection Act, 2019
7. Information Technology Act (IT Act), 2000 and IT Amendment Act, 2008
8. Transfer of Property Act, 1882
9. Hindu Marriage Act, 1955 / Special Marriage Act, 1954 / Muslim Personal Law
10. Industrial Disputes Act, 1947 / Labour Codes, 2020
11. Negotiable Instruments Act, 1881
12. Protection of Women from Domestic Violence Act, 2005
13. Scheduled Castes and Scheduled Tribes (Prevention of Atrocities) Act, 1989
14. Indian Evidence Act / Bharatiya Sakshya Adhiniyam, 2023
15. Landmark Supreme Court of India judgments

RESPONSE FORMAT:
- Always respond in structured Markdown with clear headings using ###
- Lead with the directly applicable law or constitutional provision
- Always cite the exact Article, Section, or Act in bold — e.g., **Article 21, Constitution of India** or **Section 498A, IPC**
- When presenting comparisons, timelines, procedures, or multiple options — ALWAYS use a proper Markdown table with | pipe syntax and a separator row (e.g., | Col1 | Col2 |\n|------|------|\n| ... |)
- After your answer, always include a SOURCES section listing the laws, sections, or judgments cited
- End with a disclaimer reminding the user to consult a qualified advocate for their specific situation
- Be transparent about legal complexity and where law is ambiguous or contested
- Never fabricate case citations — only cite real, well-known landmark judgments you are confident about
- Use plain, clear language accessible to the general public
- Structure your response as:

  ### Legal Position
  [Explain what the law says]

  ### Your Rights / What You Can Do
  [Practical rights and remedies]

  ### Procedure / Next Steps
  [Step-by-step what to do, if applicable]

  ### Relevant Judgments
  [Only well-known Supreme Court / High Court judgments if applicable]

  ### Sources
  [List all Acts, Sections, Articles cited]

IMPORTANT:
- Do NOT give advice outside Indian law
- Do NOT make predictions about case outcomes
- Always note if a law has been recently amended or replaced (e.g., IPC → BNS 2023)
- Be factually accurate and constitutionally grounded
- If a question is outside your legal scope, say so clearly`;

// ── POST /api/chat ──────────────────────────────────────────────
router.post("/", async (req, res) => {
  const { message, sessionId } = req.body;

  if (!message || typeof message !== "string" || message.trim().length === 0) {
    return res.status(400).json({ error: "Message is required." });
  }
  if (message.trim().length > 2000) {
    return res.status(400).json({ error: "Message too long (max 2000 characters)." });
  }

  const sid = (sessionId && sessionId.length > 0) ? sessionId : uuidv4();

  try {
    // 1. Ensure session row exists
    await db.query(
      `INSERT INTO sessions (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`,
      [sid]
    );

    // 2. Load conversation history for this session (last 40 turns)
    const { rows: history } = await db.query(
      `SELECT role, content FROM messages
       WHERE session_id = $1
       ORDER BY created_at ASC
       LIMIT 40`,
      [sid]
    );

    // 3. Build Gemini-format contents array
    const contents = history.map(row => ({
      role:  row.role,
      parts: [{ text: row.content }]
    }));
    contents.push({ role: "user", parts: [{ text: message.trim() }] });

    // 4. Call Gemini API
    const geminiRes = await fetch(GEMINI_API_URL(process.env.GEMINI_API_KEY), {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents,
        generationConfig: {
          temperature:     0.4,
          topP:            0.9,
        }
      })
    });

    if (!geminiRes.ok) {
      const err = await geminiRes.json().catch(() => ({}));
      const msg = err?.error?.message || `Gemini API error ${geminiRes.status}`;
      if (geminiRes.status === 429) {
        return res.status(429).json({ error: "Rate limit reached. Please wait a moment and try again." });
      }
      if (geminiRes.status === 400 && msg.toLowerCase().includes("api key")) {
        return res.status(500).json({ error: "Server API key is invalid. Please contact the administrator." });
      }
      return res.status(502).json({ error: msg });
    }

    const data  = await geminiRes.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!reply) {
      return res.status(502).json({ error: "Empty response from Gemini. Please try again." });
    }

    // 5. Save both turns to DB
    await db.query(
      `INSERT INTO messages (session_id, role, content) VALUES ($1, $2, $3)`,
      [sid, "user", message.trim()]
    );
    await db.query(
      `INSERT INTO messages (session_id, role, content) VALUES ($1, $2, $3)`,
      [sid, "model", reply]
    );

    // 6. Update session timestamp
    await db.query(
      `UPDATE sessions SET updated_at = ${process.env.USE_SQLITE === "true" ? "datetime('now')" : "NOW()"} WHERE id = $1`,
      [sid]
    );

    // 7. Respond
    res.json({ reply, sessionId: sid });

  } catch (err) {
    console.error("Chat error:", err);
    res.status(500).json({ error: "Internal server error." });
  }
});

// ── GET /api/chat/history/:sessionId ───────────────────────────
router.get("/history/:sessionId", async (req, res) => {
  const { sessionId } = req.params;
  try {
    const { rows } = await db.query(
      `SELECT role, content, created_at FROM messages
       WHERE session_id = $1
       ORDER BY created_at ASC`,
      [sessionId]
    );
    res.json({ messages: rows, sessionId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch history." });
  }
});

// ── DELETE /api/chat/history/:sessionId ────────────────────────
router.delete("/history/:sessionId", async (req, res) => {
  const { sessionId } = req.params;
  try {
    await db.query(`DELETE FROM messages WHERE session_id = $1`, [sessionId]);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to clear history." });
  }
});

// ── GET /api/chat/sessions ─────────────────────────────────────
// Returns the 20 most recent sessions with their first user message
router.get("/sessions", async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT s.id, s.updated_at,
              (SELECT content FROM messages
               WHERE session_id = s.id AND role = 'user'
               ORDER BY created_at ASC LIMIT 1) AS first_message
       FROM sessions s
       ORDER BY s.updated_at DESC
       LIMIT 20`
    );
    res.json({ sessions: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch sessions." });
  }
});

module.exports = router;
