# NyayaBot — Deployment Guide

---

## Project Structure

```
nyaya-bot/
├── frontend/               ← Static HTML/CSS/JS app
│   ├── index.html
│   ├── css/style.css
│   ├── js/app.js
│   └── DEPLOYMENT.md
│
└── backend/                ← Node.js + Express server
    ├── server.js
    ├── routes/chat.js
    ├── db/
    │   ├── index.js        ← DB connection (PostgreSQL or SQLite)
    │   └── migrate.js      ← PostgreSQL table setup
    ├── .env.example        ← Copy to .env and fill in your key
    └── package.json
```

---

## Quick Start (Local — SQLite, simplest)

```bash
cd backend
cp .env.example .env
```

Edit `.env`:
```
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.5-flash
PORT=3001
USE_SQLITE=true
```

```bash
npm install
npm run dev
```

Open **http://localhost:3001** — done. No database setup needed.

---

## Quick Start (Local — PostgreSQL)

```bash
# Create database
createdb nyayabot

cd backend
cp .env.example .env
# Set DATABASE_URL=postgresql://localhost:5432/nyayabot
# Set GEMINI_API_KEY=your_key_here

npm install
npm run migrate   # creates tables
npm run dev
```

Open **http://localhost:3001**

---

## Getting a Gemini API Key

1. Go to **https://aistudio.google.com/apikey**
2. Sign in with your Google account
3. Click **"Create API Key"**
4. Copy the key into your `.env` file

---

## Deployment

### Railway (Recommended)
```bash
npm install -g @railway/cli
railway login
cd backend
railway init
# Add PostgreSQL plugin in Railway dashboard
# Set GEMINI_API_KEY in Variables
railway up
```

### Render
1. Push to GitHub
2. New Web Service → connect repo
3. Build Command: `cd backend && npm install`
4. Start Command: `cd backend && npm start`
5. Add PostgreSQL database from Render dashboard
6. Set env vars: `GEMINI_API_KEY`, `DATABASE_URL`

### VPS (Ubuntu)
```bash
git clone <your-repo> && cd nyaya-bot/backend
npm install
cp .env.example .env && nano .env
npm run migrate

npm install -g pm2
pm2 start server.js --name nyayabot
pm2 save && pm2 startup
```

Then point Nginx to `localhost:3001` and run `certbot` for HTTPS.

---

## Environment Variables

| Variable           | Required | Description                                      |
|--------------------|----------|--------------------------------------------------|
| `GEMINI_API_KEY`   | ✅        | Gemini API key from aistudio.google.com          |
| `GEMINI_MODEL`     | ✅        | e.g. `gemini-2.5-flash`                          |
| `USE_SQLITE`       | optional | `true` = SQLite (no Postgres needed)             |
| `DATABASE_URL`     | optional | PostgreSQL connection string                     |
| `PORT`             | optional | Server port (default 3001)                       |
| `FRONTEND_ORIGIN`  | optional | CORS origin for production                       |

---

## API Endpoints

| Method   | Endpoint                          | Description                     |
|----------|-----------------------------------|---------------------------------|
| POST     | `/api/chat`                       | Send a message                  |
| GET      | `/api/chat/history/:sessionId`    | Load conversation history       |
| DELETE   | `/api/chat/history/:sessionId`    | Clear a conversation            |
| GET      | `/api/chat/sessions`              | List recent sessions            |
| GET      | `/api/health`                     | Health check                    |

---

⚠ *NyayaBot provides general legal information only. Not a substitute for qualified legal advice.*
