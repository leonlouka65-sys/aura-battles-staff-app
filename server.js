const express = require("express");
const fs = require("fs");
const path = require("path");
const { v4: uuidv4 } = require("uuid");
const fetch = require("node-fetch");

const app = express();
const PORT = process.env.PORT || 3000;

// Secrets via environment variables
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "";
const WEBHOOK = process.env.DISCORD_WEBHOOK_URL || "";

app.use(express.json({ limit: "1mb" }));
app.use(express.static("public"));

const APPS_FILE = path.join(__dirname, "applications.json");

// Ensure applications.json exists
if (!fs.existsSync(APPS_FILE)) {
  fs.writeFileSync(APPS_FILE, "[]");
}

// Serve admin page at /admin
app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

// Helper: safe string clip for Discord embed limits
function clip(v, n) {
  const s = (v ?? "").toString().trim();
  if (!s) return "—";
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function yesNo(v) {
  const s = (v ?? "").toString().trim().toLowerCase();
  if (s === "yes" || s === "y") return "Yes";
  if (s === "no" || s === "n") return "No";
  return clip(v, 40);
}

// =======================
// APPLY ROUTE
// =======================
app.post("/apply", async (req, res) => {
  const d = req.body || {};

  // Required fields
  const requiredFields = [
    "discordUsername",
    "discordUserId",
    "age",
    "timezone",
    "timeInAura",
    "hoursPerWeek",
    "activeTimes",
    "modBefore",
    "modExperience",
    "scenarioSpam",
    "scenarioArgue",
    "scenarioFriend",
    "scenarioAbuse",
    "rulesFamiliar",
    "whyChoose",
    "playGame"
  ];

  for (const field of requiredFields) {
    if (!d[field] || String(d[field]).trim() === "") {
      return res.status(400).json({ error: `Missing field: ${field}` });
    }
  }

  // Validate Discord ID
  if (!/^\d{10,25}$/.test(String(d.discordUserId).trim())) {
    return res.status(400).json({ error: "Discord User ID must be 10–25 digits." });
  }

  // Validate rules familiarity (1-10)
  const rf = Number(d.rulesFamiliar);
  if (!Number.isFinite(rf) || rf < 1 || rf > 10) {
    return res.status(400).json({ error: "Rules familiarity must be between 1 and 10." });
  }

  // Load existing apps
  const apps = JSON.parse(fs.readFileSync(APPS_FILE, "utf8"));

  // Build app object
  const appData = {
    id: uuidv4(),
    status: "pending",
    submitted: new Date().toISOString(),

    discordUsername: String(d.discordUsername).trim(),
    discordUserId: String(d.discordUserId).trim(),
    age: String(d.age).trim(),
    timezone: String(d.timezone).trim(),

    timeInAura: String(d.timeInAura).trim(),
    hoursPerWeek: String(d.hoursPerWeek).trim(),
    activeTimes: String(d.activeTimes).trim(),

    modBefore: String(d.modBefore).trim(),
    serversRoles: d.serversRoles ? String(d.serversRoles).trim() : "N/A",
    modExperience: String(d.modExperience).trim(),

    scenarioSpam: String(d.scenarioSpam).trim(),
    scenarioArgue: String(d.scenarioArgue).trim(),
    scenarioFriend: String(d.scenarioFriend).trim(),
    scenarioAbuse: String(d.scenarioAbuse).trim(),

    rulesFamiliar: String(d.rulesFamiliar).trim(),
    whyChoose: String(d.whyChoose).trim(),
    playGame: String(d.playGame).trim(),
    anythingElse: d.anythingElse ? String(d.anythingElse).trim() : ""
  };

  // Save
  apps.push(appData);
  fs.writeFileSync(APPS_FILE, JSON.stringify(apps, null, 2));

  // Post to Discord (2 clean embeds)
  if (WEBHOOK) {
    const embed1 = {
      title: "New Staff Application",
      color: 0x8b5cf6,
      fields: [
        { name: "Discord Username", value: clip(appData.discordUsername, 200), inline: true },
        { name: "Discord User ID", value: clip(appData.discordUserId, 200), inline: true },
        { name: "Age", value: clip(appData.age, 50), inline: true },

        { name: "Timezone", value: clip(appData.timezone, 80), inline: true },
        { name: "Time in Aura Battles", value: clip(appData.timeInAura, 120), inline: true },
        { name: "Hours/Week", value: clip(appData.hoursPerWeek, 50), inline: true },

        { name: "Active Times", value: clip(appData.activeTimes, 300), inline: false },
        { name: "Moderated Before?", value: yesNo(appData.modBefore), inline: true },
        { name: "Plays Aura Battles?", value: yesNo(appData.playGame), inline: true },
        { name: "Rules Familiarity (1–10)", value: clip(appData.rulesFamiliar, 20), inline: true },

        { name: "Servers & Roles", value: clip(appData.serversRoles || "N/A", 800), inline: false },
        { name: "Moderation Experience", value: clip(appData.modExperience, 1024), inline: false },
        { name: "Why Choose You", value: clip(appData.whyChoose, 1024), inline: false }
      ],
      footer: { text: `App ID: ${appData.id} • Status: pending` },
      timestamp: new Date().toISOString()
    };

    const embed2 = {
      title: "Scenario Responses",
      color: 0x22d3ee,
      fields: [
        { name: "Spam & ignoring warnings", value: clip(appData.scenarioSpam, 1024), inline: false },
        { name: "Argument escalating", value: clip(appData.scenarioArgue, 1024), inline: false },
        { name: "Friend breaking rules", value: clip(appData.scenarioFriend, 1024), inline: false },
        { name: "Staff abuse accusation", value: clip(appData.scenarioAbuse, 1024), inline: false },
        { name: "Anything else", value: clip(appData.anythingElse || "—", 1024), inline: false }
      ],
      footer: { text: `App ID: ${appData.id}` },
      timestamp: new Date().toISOString()
    };

    fetch(WEBHOOK, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ embeds: [embed1, embed2] })
    }).catch(() => {});
  }

  res.json({ success: true, id: appData.id });
});

// =======================
// ADMIN ROUTES
// =======================
app.get("/admin/apps", (req, res) => {
  if (!ADMIN_TOKEN || req.headers.authorization !== ADMIN_TOKEN) {
    return res.status(403).json({ error: "Unauthorized" });
  }

  const apps = JSON.parse(fs.readFileSync(APPS_FILE, "utf8"));
  res.json(apps);
});

app.post("/admin/update", (req, res) => {
  if (!ADMIN_TOKEN || req.headers.authorization !== ADMIN_TOKEN) {
    return res.status(403).json({ error: "Unauthorized" });
  }

  const { id, status } = req.body || {};
  if (!id || !status) {
    return res.status(400).json({ error: "Missing id or status" });
  }

  const apps = JSON.parse(fs.readFileSync(APPS_FILE, "utf8"));
  const appEntry = apps.find(a => a.id === id);

  if (!appEntry) return res.status(404).json({ error: "Application not found" });

  appEntry.status = status;
  appEntry.updated = new Date().toISOString();

  fs.writeFileSync(APPS_FILE, JSON.stringify(apps, null, 2));
  res.json({ success: true });
});

// =======================
// START SERVER
// =======================
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Admin panel: http://localhost:${PORT}/admin`);
});