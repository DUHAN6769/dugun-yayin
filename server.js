const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.YOUTUBE_API_KEY || "";
const LOCK_MS = 45000;

let activeVideoId = process.env.YOUTUBE_VIDEO_ID || "";
let liveChatId = "";
let nextPageToken = "";
let pollTimer = null;

const seats = {
  gelin: null,
  damat: null,
  davulcu: null,
  zurnaci: null
};

function normalize(text) {
  return (text || "")
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/İ/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .trim();
}

function detectRole(text) {
  const clean = normalize(text).replace(/^!/, "");
  if (/\bgelin\b/.test(clean)) return "gelin";
  if (/\bdamat\b/.test(clean)) return "damat";
  if (/\bdavul(cu)?\b/.test(clean)) return "davulcu";
  if (/\bzurna(ci)?\b/.test(clean)) return "zurnaci";
  return null;
}

function assignSeat(role, name, avatar) {
  const now = Date.now();
  const current = seats[role];
  if (current && current.lockedUntil > now) return false;

  seats[role] = {
    name: (name || "Misafir").slice(0, 14),
    avatar: avatar || "",
    lockedUntil: now + LOCK_MS
  };
  return true;
}

async function fetchLiveChatId(videoId) {
  const url = `https://googleapis.com{encodeURIComponent(videoId)}&key=${encodeURIComponent(API_KEY)}`;
  const res = await fetch(url);
  const data = await res.json();
  return data.items?.[0]?.liveStreamingDetails?.activeLiveChatId || "";
}

async function pollChat() {
  if (!API_KEY || !activeVideoId) return;
  try {
    if (!liveChatId) {
      liveChatId = await fetchLiveChatId(activeVideoId);
      if (!liveChatId) return;
    }

    let url = `https://googleapis.com{encodeURIComponent(liveChatId)}&part=snippet,authorDetails&key=${encodeURIComponent(API_KEY)}`;
    if (nextPageToken) url += `&pageToken=${encodeURIComponent(nextPageToken)}`;

    const res = await fetch(url);
    const data = await res.json();
    if (data.nextPageToken) nextPageToken = data.nextPageToken;

    for (const item of data.items || []) {
      const msg = item.snippet?.displayMessage || "";
      const role = detectRole(msg);
      if (role) {
        assignSeat(
          role,
          item.authorDetails?.displayName,
          item.authorDetails?.profileImageUrl
        );
      }
    }
  } catch (err) {
    console.error("Sohbet okuma hatasi:", err.message);
  }
}

function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(pollChat, 6000);
}

app.get("/api/state", (req, res) => {
  const v = (req.query.v || "").trim();
  if (v && v !== activeVideoId) {
    activeVideoId = v;
    liveChatId = "";
    nextPageToken = "";
    pollChat();
  }
  res.json({ now: Date.now(), videoId: activeVideoId, seats });
});

app.get("/api/test", (req, res) => {
  const role = detectRole(req.query.role || "");
  if (!role) return res.status(400).json({ ok: false });
  const ok = assignSeat(role, req.query.name || "Test Izleyici", "");
  res.json({ ok, seats });
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, () => {
  console.log("Sunucu hazir:", PORT);
  startPolling();
});
