/* ─── NyayaBot — AI Legal Advisor for India ─ */

// ── Backend API URL
// In development: http://localhost:3001
// In production:  same origin (Express serves the frontend), so use relative path
const BACKEND_URL = (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
  ? "http://localhost:3001"
  : "";

// System instruction lives in backend/routes/chat.js

// ─── State ──────────────────────────────────────────────────
let isLoading = false;
// Session ID — persists conversation history across page refreshes
let sessionId = localStorage.getItem("nyayabot_session") || null;

// ─── DOM ────────────────────────────────────────────────────
const chatContainer = document.getElementById("chatContainer");
const messagesEl    = document.getElementById("messages");
const welcomeState  = document.getElementById("welcomeState");
const userInput     = document.getElementById("userInput");
const sendBtn       = document.getElementById("sendBtn");
const clearBtn      = document.getElementById("clearBtn");
const sidebar       = document.getElementById("sidebar");
const menuToggle    = document.getElementById("menuToggle");
const pills         = document.querySelectorAll(".pill");
const quickQBtns    = document.querySelectorAll(".quick-q-btn");

// ─── Backend API ─────────────────────────────────────────────
async function callBackend(userMessage) {
  const resp = await fetch(`${BACKEND_URL}/api/chat`, {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body:    JSON.stringify({ message: userMessage, sessionId })
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    if (resp.status === 429) throw new Error("Rate limit reached. Please wait a moment and try again.");
    throw new Error(err.error || `Server error ${resp.status}`);
  }

  const data = await resp.json();

  // Persist sessionId so history survives page refresh
  if (data.sessionId && data.sessionId !== sessionId) {
    sessionId = data.sessionId;
    localStorage.setItem("nyayabot_session", sessionId);
  }

  return data.reply;
}

// ─── UI Helpers ─────────────────────────────────────────────
function showError(msg) {
  const el = document.createElement("div");
  el.style.cssText = `
    position:fixed;top:20px;right:20px;z-index:9999;
    background:rgba(220,50,50,0.15);border:1px solid rgba(220,50,50,0.4);
    color:#ff8080;padding:12px 18px;border-radius:10px;
    font-size:13px;font-family:'DM Sans',sans-serif;
    backdrop-filter:blur(10px);max-width:340px;
    animation:msgIn 0.3s ease both;
  `;
  el.textContent = "⚠ " + msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 5000);
}

function hideWelcome() {
  if (welcomeState && welcomeState.style.display !== "none") {
    welcomeState.style.opacity = "0";
    welcomeState.style.transform = "translateY(-10px)";
    welcomeState.style.transition = "all 0.3s ease";
    setTimeout(() => { welcomeState.style.display = "none"; }, 300);
  }
}

function scrollToBottom() {
  chatContainer.scrollTop = chatContainer.scrollHeight;
}

function autoResize(el) {
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 160) + "px";
}

// ─── Message Rendering ───────────────────────────────────────
function renderMessage(role, content) {
  hideWelcome();
  const msg    = document.createElement("div");
  msg.classList.add("message", role);

  const avatar = document.createElement("div");
  avatar.classList.add("msg-avatar");
  avatar.textContent = role === "user" ? "U" : "⚖";

  const bubble = document.createElement("div");
  bubble.classList.add("msg-bubble");
  bubble.innerHTML = role === "user"
    ? escapeHtml(content)
    : formatBotResponse(content);

  msg.appendChild(avatar);
  msg.appendChild(bubble);
  messagesEl.appendChild(msg);
  scrollToBottom();
  return msg;
}

function renderTyping() {
  const msg    = document.createElement("div");
  msg.classList.add("message", "bot");
  msg.id = "typingMsg";

  const avatar = document.createElement("div");
  avatar.classList.add("msg-avatar");
  avatar.textContent = "⚖";

  const bubble = document.createElement("div");
  bubble.classList.add("msg-bubble");
  bubble.innerHTML = `<div class="typing-indicator">
    <div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div>
  </div>`;

  msg.appendChild(avatar);
  msg.appendChild(bubble);
  messagesEl.appendChild(msg);
  scrollToBottom();
}

function removeTyping() {
  const t = document.getElementById("typingMsg");
  if (t) t.remove();
}

// ─── Inline Markdown ─────────────────────────────────────────
function inlineMarkdown(text) {
  return text
    .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
    .replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>")
    .replace(/\*(.+?)\*/g,"<em>$1</em>")
    .replace(/`(.+?)`/g,'<code class="inline-code">$1</code>');
}

// ─── Markdown Table Parser ────────────────────────────────────
function parseMarkdownTables(text) {
  const lines = text.split("\n");
  const out   = [];
  let i = 0;

  const hasPipe   = (l) => l.includes("|");
  const isSepLine = (l) => /^\s*\|?[\s|:]*\-[\-\s|:]*$/.test(l.trim());

  while (i < lines.length) {
    const curr = lines[i];
    const next = lines[i + 1] || "";

    if (hasPipe(curr) && isSepLine(next)) {
      const tableLines = [curr, next];
      let j = i + 2;
      while (j < lines.length && hasPipe(lines[j])) {
        tableLines.push(lines[j]);
        j++;
      }

      const parseRow = (l) =>
        l.trim().replace(/^\|/,"").replace(/\|$/,"").split("|").map(c => c.trim());

      const headers  = parseRow(tableLines[0]);
      const sepCells = parseRow(tableLines[1]);
      const numCols  = headers.length;

      const aligns = sepCells.map(s => {
        const t = s.trim();
        if (t.startsWith(":") && t.endsWith(":")) return "center";
        if (t.endsWith(":"))  return "right";
        return "left";
      });

      const thHTML = headers.map((cell, ci) =>
        `<th style="text-align:${aligns[ci]}">${inlineMarkdown(cell)}</th>`
      ).join("");

      const dataRows = tableLines.slice(2);
      const tbodyHTML = dataRows.map((dl, rowIdx) => {
        const cells = parseRow(dl);
        const tds = Array.from({ length: numCols }, (_, ci) =>
          `<td style="text-align:${aligns[ci]}">${inlineMarkdown(cells[ci] ?? "")}</td>`
        ).join("");
        return `<tr${rowIdx % 2 !== 0 ? ' class="alt-row"' : ""}>${tds}</tr>`;
      }).join("");

      out.push(`<div class="md-table-wrap"><table class="md-table"><thead><tr>${thHTML}</tr></thead><tbody>${tbodyHTML}</tbody></table></div>`);
      i = j;
    } else {
      out.push(curr);
      i++;
    }
  }
  return out.join("\n");
}

// ─── Format Bot Response ─────────────────────────────────────
function formatBotResponse(text) {
  // 1. Extract Sources block
  let sourcesHtml = "";
  const srcMatch = text.match(/###\s*Sources\s*\n([\s\S]*?)(?=###|$)/i);
  if (srcMatch) {
    const tags = srcMatch[1].trim().split("\n")
      .filter(l => l.trim().replace(/^[-*]\s*/,"").length > 0)
      .map(l => `<span class="source-tag">${escapeHtml(l.trim().replace(/^[-*•]\s*/,""))}</span>`)
      .join("");
    sourcesHtml = `<div class="sources-block"><div class="sources-label">📚 Legal Sources</div>${tags}</div>`;
    text = text.replace(/###\s*Sources\s*\n[\s\S]*?(?=###|$)/i, "");
  }

  // 2. Extract disclaimer
  let disclaimerHtml = `<div class="disclaimer-inline">⚠ This information is for general awareness only. Please consult a qualified advocate for advice specific to your situation.</div>`;
  const discMatch = text.match(/(\*\*Disclaimer.*?\*\*.*?$|⚠.*?disclaimer.*?$|Note:.*?advocate.*?$)/im);
  if (discMatch) {
    disclaimerHtml = `<div class="disclaimer-inline">⚠ ${escapeHtml(discMatch[0].replace(/\*\*/g,"").trim())}</div>`;
    text = text.replace(discMatch[0], "");
  }

  // 3. Parse tables first
  text = parseMarkdownTables(text);

  // 4. Protect rendered tables from further transforms
  const PH = "\x00T";
  const tableBlocks = [];
  text = text.replace(/<div class="md-table-wrap">[\s\S]*?<\/div>/g, m => {
    tableBlocks.push(m);
    return PH + (tableBlocks.length - 1) + "\x00";
  });

  // 5. Convert remaining Markdown
  let html = text
    .replace(/###\s+(.+)/g,    "<h3>$1</h3>")
    .replace(/##\s+(.+)/g,     "<h3>$1</h3>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g,     "<em>$1</em>")
    .replace(/`(.+?)`/g,       '<code class="inline-code">$1</code>')
    .replace(/^\s*[-*•]\s+(.+)/gm, "<li>$1</li>")
    .replace(/^\s*\d+\.\s+(.+)/gm, "<li>$1</li>")
    .replace(/(<li>[\s\S]*?<\/li>\n?)+/g, m => `<ul>${m}</ul>`)
    .replace(/\n\n+/g, "</p><p>")
    .replace(/\n/g,    "<br/>");

  // 6. Restore tables
  tableBlocks.forEach((b, i) => { html = html.replace(PH + i + "\x00", b); });

  // 7. Tidy
  if (!html.startsWith("<")) html = "<p>" + html + "</p>";
  html = html.replace(/<p><\/p>/g,"").replace(/<p><br\/><\/p>/g,"");

  return html + sourcesHtml + disclaimerHtml;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g,"&amp;").replace(/</g,"&lt;")
    .replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

// ─── Send Message ─────────────────────────────────────────────
async function sendMessage(rawText) {
  const text = rawText.trim();
  if (!text || isLoading) return;

  isLoading = true;
  sendBtn.disabled = true;
  userInput.value = "";
  autoResize(userInput);

  renderMessage("user", text);
  renderTyping();

  try {
    const reply = await callBackend(text);

    removeTyping();
    renderMessage("bot", reply);

  } catch (err) {
    removeTyping();
    console.error("NyayaBot error:", err);
    showError(err.message || "Network error. Please check your connection.");
    renderMessage("bot", `⚠ **Error:** ${err.message || "Something went wrong. Please try again."}`);
  }

  isLoading = false;
  sendBtn.disabled = false;
  userInput.focus();
}

// ─── Events ───────────────────────────────────────────────────
sendBtn.addEventListener("click", () => sendMessage(userInput.value));

userInput.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(userInput.value); }
});
userInput.addEventListener("input", () => autoResize(userInput));

clearBtn.addEventListener("click", async () => {
  if (!sessionId) return;
  if (confirm("Clear this conversation?")) {
    try {
      await fetch(`${BACKEND_URL}/api/chat/history/${sessionId}`, { method: "DELETE" });
    } catch (e) { /* ignore network errors on clear */ }
    sessionId = null;
    localStorage.removeItem("nyayabot_session");
    messagesEl.innerHTML = "";
    welcomeState.style.display = "";
    welcomeState.style.opacity = "1";
    welcomeState.style.transform = "";
  }
});

pills.forEach(pill => {
  pill.addEventListener("click", () => {
    pills.forEach(p => p.classList.remove("active"));
    pill.classList.add("active");
    userInput.value = `Explain the key provisions and rights under ${pill.dataset.topic} in India.`;
    autoResize(userInput);
    userInput.focus();
  });
});

quickQBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    sendMessage(btn.dataset.q);
    if (window.innerWidth <= 768) {
      sidebar.classList.remove("open");
      overlay.classList.remove("show");
    }
  });
});

// Mobile sidebar
const overlay = document.createElement("div");
overlay.classList.add("sidebar-overlay");
document.body.appendChild(overlay);
menuToggle.addEventListener("click", () => {
  sidebar.classList.toggle("open");
  overlay.classList.toggle("show");
});
overlay.addEventListener("click", () => {
  sidebar.classList.remove("open");
  overlay.classList.remove("show");
});

// Init
userInput.focus();
