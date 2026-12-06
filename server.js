const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(express.json({ verify: rawBodySaver }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));

// --- Config ---

const CONFIG_PATH = path.join(__dirname, "config.json");

function loadConfig() {
  if (fs.existsSync(CONFIG_PATH)) {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  }
  return {
    triggerKeyword: env("TRIGGER_KEYWORD", "duck"),
    dmMessage: env("DM_MESSAGE", "Hey! 🦆 Thanks for commenting! Here's the link to our store:"),
    storeLink: env("STORE_LINK", "https://your-store.com"),
  };
}

function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
}

function env(key, fallback) {
  return process.env[key] || fallback;
}

// --- Activity Log ---

const LOG_PATH = path.join(__dirname, "activity.json");

function loadLog() {
  if (fs.existsSync(LOG_PATH)) {
    return JSON.parse(fs.readFileSync(LOG_PATH, "utf8"));
  }
  return [];
}

function appendLog(entry) {
  const log = loadLog();
  log.unshift({ ...entry, timestamp: new Date().toISOString() });
  if (log.length > 200) log.length = 200;
  fs.writeFileSync(LOG_PATH, JSON.stringify(log, null, 2));
}

// --- Signature Verification ---

function rawBodySaver(req, _res, buf) {
  req.rawBody = buf;
}

function verifySignature(req) {
  const signature = req.headers["x-hub-signature-256"];
  if (!signature || !process.env.META_APP_SECRET) return true; // skip if not configured
  const expected = "sha256=" + crypto
    .createHmac("sha256", process.env.META_APP_SECRET)
    .update(req.rawBody)
    .digest("hex");
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

// --- Instagram Graph API ---

async function sendDirectMessage(recipientId, messageText) {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN;
  const igAccountId = process.env.INSTAGRAM_ACCOUNT_ID;
  if (!token || !igAccountId) {
    console.error("Missing INSTAGRAM_ACCESS_TOKEN or INSTAGRAM_ACCOUNT_ID");
    return null;
  }

  const url = `https://graph.instagram.com/v21.0/${igAccountId}/messages`;
  const body = {
    recipient: { id: recipientId },
    message: { text: messageText },
  };

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (data.error) {
      console.error("Instagram API error:", data.error);
      return null;
    }
    console.log(`DM sent to ${recipientId}`);
    return data;
  } catch (err) {
    console.error("Failed to send DM:", err.message);
    return null;
  }
}

async function getCommentDetails(commentId) {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN;
  if (!token) return null;
  try {
    const url = `https://graph.instagram.com/v21.0/${commentId}?fields=text,from,timestamp&access_token=${token}`;
    const res = await fetch(url);
    return await res.json();
  } catch (err) {
    console.error("Failed to get comment:", err.message);
    return null;
  }
}

// --- Deduplication ---

const SENT_PATH = path.join(__dirname, "sent.json");

function loadSent() {
  if (fs.existsSync(SENT_PATH)) {
    try { return new Set(JSON.parse(fs.readFileSync(SENT_PATH, "utf8"))); } catch {}
  }
  return new Set();
}

function saveSent(set) {
  fs.writeFileSync(SENT_PATH, JSON.stringify([...set]));
}

function alreadySent(commenterId) {
  const sent = loadSent();
  if (sent.has(commenterId)) return true;
  sent.add(commenterId);
  saveSent(sent);
  return false;
}

// --- Webhook Endpoints ---

// Verification (GET)
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === env("VERIFY_TOKEN", "")) {
    console.log("Webhook verified");
    return res.status(200).send(challenge);
  }
  res.sendStatus(403);
});

// Event handler (POST)
app.post("/webhook", async (req, res) => {
  if (!verifySignature(req)) {
    console.warn("Invalid signature on webhook");
    return res.sendStatus(403);
  }

  res.sendStatus(200); // respond immediately

  const body = req.body;
  if (body.object !== "instagram") return;

  const config = loadConfig();
  const keyword = config.triggerKeyword.toLowerCase();
  const fullMessage = `${config.dmMessage}\n\n${config.storeLink}`;

  for (const entry of body.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field !== "comments") continue;

      const value = change.value;
      const commentText = (value.text || "").toLowerCase().trim();

      if (!commentText.includes(keyword)) {
        appendLog({
          type: "ignored",
          comment: value.text,
          from: value.from?.username || "unknown",
          reason: `No keyword "${config.triggerKeyword}"`,
        });
        continue;
      }

      const commenterId = value.from?.id;
      const mediaId = value.media?.id;

      if (!commenterId) {
        appendLog({ type: "error", comment: value.text, reason: "No commenter ID" });
        continue;
      }

      if (alreadySent(commenterId)) {
        appendLog({
          type: "skipped",
          comment: value.text,
          from: value.from?.username || "unknown",
          reason: "Already DMed for this post",
        });
        continue;
      }

      const result = await sendDirectMessage(commenterId, fullMessage);

      appendLog({
        type: result ? "sent" : "failed",
        comment: value.text,
        from: value.from?.username || "unknown",
        mediaId,
      });
    }
  }
});

// --- Dashboard API ---

app.get("/api/config", (_req, res) => {
  res.json(loadConfig());
});

app.post("/api/config", (req, res) => {
  const { triggerKeyword, dmMessage, storeLink } = req.body;
  const config = {
    triggerKeyword: triggerKeyword || "duck",
    dmMessage: dmMessage || "",
    storeLink: storeLink || "",
  };
  saveConfig(config);
  res.json({ ok: true, config });
});

app.get("/api/activity", (_req, res) => {
  res.json(loadLog());
});

app.get("/api/status", (_req, res) => {
  res.json({
    connected: !!(process.env.INSTAGRAM_ACCESS_TOKEN && process.env.INSTAGRAM_ACCOUNT_ID),
    igAccountId: process.env.INSTAGRAM_ACCOUNT_ID ? "***" + process.env.INSTAGRAM_ACCOUNT_ID.slice(-4) : null,
  });
});

// --- Start ---

const PORT = parseInt(env("PORT", "3000"), 10);
app.listen(PORT, () => {
  console.log(`\n🦆 Insta DM Bot running on http://localhost:${PORT}`);
  console.log(`   Webhook URL: http://localhost:${PORT}/webhook`);
  console.log(`   Dashboard:   http://localhost:${PORT}\n`);
  if (!process.env.INSTAGRAM_ACCESS_TOKEN) {
    console.log("⚠️  No INSTAGRAM_ACCESS_TOKEN set — see SETUP.md\n");
  }
});
