    require("dotenv").config();
    const express = require("express");
    const cors = require("cors");
    const fetch = require("node-fetch");
    const path = require("path");
    const helmet = require("helmet");
    const rateLimit = require("express-rate-limit");
    const bcrypt = require("bcryptjs");
    const jwt = require("jsonwebtoken");
    const db = require("./db");
    const authenticate = require("./middleware/auth");
    const { register } = require("module");
    
    const app = express();
    const PORT = process.env.PORT || 3000;
    
    app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
    app.use(cors({ origin: process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(",") : true }));
    app.use(express.json({ limit: "20kb" }));
    
    app.use((req, res, next) => {
        console.log("REQUEST:", req.method, req.url);
    
        res.on("finish", () => {
            console.log("RESPONSE:", res.statusCode, req.method, req.url);
        });
    
        next();
    });
    
    app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 150, standardHeaders: "draft-7", legacyHeaders: false }));
    const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false });
    app.use(express.static(path.join(__dirname, "public")));
    
    // ── Database health ──
    app.get("/api/health", async (_req, res) => {
      try { await db.query("SELECT 1"); res.json({ status: "ok", database: "connected" }); }
      catch (_) { res.status(503).json({ status: "error", database: "unavailable" }); }
    });
    
    // ── Authentication ──
    app.post("/api/auth/register", authLimiter, async (req, res) => {
      try {
          if (!process.env.JWT_SECRET ||
        process.env.JWT_SECRET.length < 32) {
      return res.status(500).json({
        error: "Server authentication is not configured."
      });
    }
        const name = String(req.body?.name || "").trim();
        const email = String(req.body?.email || "").trim().toLowerCase();
        const password = String(req.body?.password || "");
    
        // Validate name
        if (name.length < 2 || name.length > 100) {
          return res.status(400).json({
            error: "Name must be between 2 and 100 characters."
          });
        }
    
        // Validate email
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return res.status(400).json({
            error: "Enter a valid email address."
          });
        }
    
        // Validate password
        if (password.length < 8 || password.length > 72) {
          return res.status(400).json({
            error: "Password must be at least 8 characters."
          });
        }
    
        // Check existing user
        const [existing] = await db.execute(
          "SELECT id FROM users WHERE email = ?",
          [email]
        );
    
        if (existing.length > 0) {
          return res.status(409).json({
            error: "An account with this email already exists."
          });
        }
    
        // Hash password
        const passwordHash = await bcrypt.hash(password, 12);
    
        // Insert user
        const [result] = await db.execute(
          "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
          [name, email, passwordHash]
        );
    
        const user = {
          id: result.insertId,
          name,
          email,
          role: "user"
        };
    
        // Generate token
        const token = jwt.sign(
          user,
          process.env.JWT_SECRET,
          { expiresIn: "7d" }
        );
    
        return res.status(201).json({
          message: "Account created successfully!",
          token,
          user
        });
    
      } catch (err) {
        console.error("Registration error:", err);
        return res.status(500).json({
          error: "Could not create your account."
        });
      }
    });
    
    
    app.post("/api/auth/login", authLimiter, async (req, res) => {
        try {
            const email = String(req.body?.email || "")
                .trim()
                .toLowerCase();
    
            const password = String(req.body?.password || "");
    
            if (!email || !password) {
                return res.status(400).json({
                    error: "Email and password are required."
                });
            }
    
            const [rows] = await db.execute(
                `SELECT id, name, email, password_hash, role
                 FROM users
                 WHERE email = ?`,
                [email]
            );
    
            if (!rows.length) {
                return res.status(401).json({
                    error: "Incorrect email or password."
                });
            }
    
            const row = rows[0];
    
            const validPassword = await bcrypt.compare(
                password,
                row.password_hash
            );
    
            if (!validPassword) {
                return res.status(401).json({
                    error: "Incorrect email or password."
                });
            }
    
            const user = {
                id: row.id,
                name: row.name,
                email: row.email,
                role: row.role
            };
    
            if (!process.env.JWT_SECRET) {
                throw new Error("JWT_SECRET is missing.");
            }
    
            const token = jwt.sign(
                user,
                process.env.JWT_SECRET,
                { expiresIn: "7d" }
            );
    
            return res.status(200).json({
                message: "Login successful",
                token,
                user
            });
    
        } catch (err) {
            console.error("LOGIN ERROR:", err);
    
            return res.status(500).json({
                error: "Could not log in right now."
            });
        }
    });
    
    
    app.get("/api/auth/me", authenticate, async (req, res) => {
      const [rows] = await db.execute("SELECT id, name, email, role, created_at FROM users WHERE id = ?", [req.user.id]);
      if (!rows.length) return res.status(404).json({ error: "User not found." });
      res.json({ user: rows[0] });
    });
    
    // ── Saved content CRUD ──
    app.get("/api/content", authenticate, async (req, res) => {
      try {
        const [rows] = await db.execute("SELECT id, platform, niche, content_type AS contentType, tone, context_text AS context, generated_text AS text, is_favourite AS favourite, created_at AS createdAt FROM generated_content WHERE user_id = ? ORDER BY created_at DESC LIMIT 100", [req.user.id]);
        res.json({ content: rows });
      } catch (err) { console.error(err.message); res.status(500).json({ error: "Could not load saved content." }); }
    });
    
    app.post("/api/content", authenticate, async (req, res) => {
      try {
        const { platform, niche, contentType, tone, context, text } = req.body || {};
        if (![platform, niche, contentType, tone, text].every(v => typeof v === "string" && v.trim())) return res.status(400).json({ error: "Content details are incomplete." });
        if (text.length > 30000) return res.status(400).json({ error: "Generated content is too long to save." });
        const [result] = await db.execute("INSERT INTO generated_content (user_id, platform, niche, content_type, tone, context_text, generated_text) VALUES (?, ?, ?, ?, ?, ?, ?)", [req.user.id, platform, niche, contentType, tone, String(context || "").slice(0, 300), text]);
        res.status(201).json({ id: result.insertId, message: "Content saved to your library." });
      } catch (err) { console.error(err.message); res.status(500).json({ error: "Could not save content." }); }
    });
    
    app.put("/api/content/:id", authenticate, async (req, res) => {
      try {
        const { text, favourite } = req.body || {};
        const updates = []; const values = [];
        if (typeof text === "string" && text.trim() && text.length <= 30000) { updates.push("generated_text = ?"); values.push(text); }
        if (typeof favourite === "boolean") { updates.push("is_favourite = ?"); values.push(favourite); }
        if (!updates.length) return res.status(400).json({ error: "No valid changes provided." });
        values.push(req.params.id, req.user.id);
        const [result] = await db.execute(`UPDATE generated_content SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`, values);
        if (!result.affectedRows) return res.status(404).json({ error: "Saved content not found." });
        res.json({ message: "Saved content updated." });
      } catch (err) { console.error(err.message); res.status(500).json({ error: "Could not update content." }); }
    });
    
    app.delete("/api/content/:id", authenticate, async (req, res) => {
      try {
        const [result] = await db.execute("DELETE FROM generated_content WHERE id = ? AND user_id = ?", [req.params.id, req.user.id]);
        if (!result.affectedRows) return res.status(404).json({ error: "Saved content not found." });
        res.json({ message: "Content deleted." });
      } catch (err) { console.error(err.message); res.status(500).json({ error: "Could not delete content." }); }
    });
    
    // ── Admin overview (admin role only) ──
    app.get("/api/admin/overview", authenticate, async (req, res) => {
      if (req.user.role !== "admin") return res.status(403).json({ error: "Admin access required." });
      try {
        const [[users]] = await db.query("SELECT COUNT(*) AS totalUsers FROM users");
        const [[content]] = await db.query("SELECT COUNT(*) AS totalGenerations FROM generated_content");
        res.json({ totalUsers: users.totalUsers, totalGenerations: content.totalGenerations });
      } catch (err) { res.status(500).json({ error: "Could not load admin statistics." }); }
    });
    app.use(express.json());
    
    // ── Instagram Analytics AI ──
    app.post("/api/instagram/analyze", authenticate, async (req, res) => {  try {
        const {
          username,
          followers,
          following,
          posts,
          likes,
          comments,
          views
        } = req.body || {};
    
        // Validate username
        const cleanUsername = String(username || "")
          .trim()
          .replace(/^@/, "");
    
        if (!/^[a-zA-Z0-9._]{1,30}$/.test(cleanUsername)) {
          return res.status(400).json({
            error: "Enter a valid Instagram username."
          });
        }
    
        // Validate numbers
        const values = {
          followers, following, posts, likes, comments, views
        };
    
        for (const [key, value] of Object.entries(values)) {
          if (
            value === undefined ||
            value === null ||
            value === "" ||
            !Number.isSafeInteger(Number(value)) ||
            Number(value) < 0
          ) {
            return res.status(400).json({
              error: "Please enter valid non-negative numbers for all statistics."
            });
          }
        }
    
        const stats = Object.fromEntries(
          Object.entries(values).map(([key, value]) => [
            key,
            Number(value)
          ])
        );
    
        if (stats.followers === 0) {
          return res.status(400).json({
            error: "Followers must be greater than zero."
          });
        }
    
        const engagementRate =
          ((stats.likes + stats.comments) / stats.followers) * 100;
    
        const apiKey = process.env.GROQ_API_KEY;
    
        if (!apiKey) {
          return res.status(500).json({
            error: "GROQ_API_KEY is missing from your .env file."
          });
        }
    
        const prompt = `
    You are an Instagram creator analytics expert.
    
    Analyze this user-provided Instagram data.
    
    Username: @${cleanUsername}
    Followers: ${stats.followers}
    Following: ${stats.following}
    Total Posts: ${stats.posts}
    Average Likes per Post: ${stats.likes}
    Average Comments per Post: ${stats.comments}
    Average Reel Views: ${stats.views}
    Calculated Engagement Rate: ${engagementRate.toFixed(2)}%
    
    Create a detailed but easy-to-understand report with these sections:
    
    1. PROFILE OVERVIEW
    2. ENGAGEMENT ANALYSIS
    3. CONTENT PERFORMANCE
    4. STRENGTHS
    5. WEAKNESSES
    6. FIVE CONTENT IDEAS
    7. FIVE GROWTH RECOMMENDATIONS
    8. 30-DAY GROWTH PLAN
    
    Important:
    - Explain that the analysis uses user-provided statistics.
    - Do not invent historical follower growth or audience demographics.
    - Do not claim to have accessed the Instagram account.
    - Do not promise a specific number of new followers.
    - Keep recommendations practical and suitable for beginners.
    `;
    
        const groqResponse = await fetch(
          "https://api.groq.com/openai/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${apiKey}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              model: "openai/gpt-oss-120b",
              messages: [
                {
                  role: "user",
                  content: prompt
                }
              ],
              max_tokens: 2500,
              temperature: 0.7
            })
          }
        );
    
        const data = await groqResponse.json();
    
        if (!groqResponse.ok) {
          console.error("Instagram Groq error:", data);
          return res.status(502).json({
            error: data?.error?.message || "AI analysis failed."
          });
        }
    
        const report = data.choices?.[0]?.message?.content?.trim();
    
        if (!report) {
          return res.status(502).json({
            error: "AI returned an empty report."
          });
        }
    
        return res.json({
          username: cleanUsername,
          engagementRate: Number(engagementRate.toFixed(2)),
          report
        });
    
      } catch (error) {
        console.error("Instagram analysis error:", error);
    
        return res.status(500).json({
          error: "Unable to analyze Instagram account right now."
        });
      }
    });
    
    
    // ── Generate endpoint ──
    app.post("/api/generate", async (req, res) => {
      const { platform, niche, contentType, tone, context } = req.body || {};
    
      if (!platform || !niche || !contentType || !tone) {
        return res.status(400).json({ error: "Missing required fields." });
      }
    
      const apiKey = process.env.GROQ_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "Server is not configured. Add GROQ_API_KEY to .env" });
      }
    
      const userPrompt = buildPrompt(platform, niche, contentType, tone, context);
    
      try {
        const apiKey = process.env.GROQ_API_KEY;
        const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
           model: "openai/gpt-oss-120b",
            messages: [{ role: "user", content: userPrompt }],
            max_tokens: 1500,
            temperature: 0.8,
          }),
        });
    
        if (!groqRes.ok) {
          const err = await groqRes.json().catch(() => ({}));
          return res.status(groqRes.status).json({ error: err?.error?.message || "Groq API error" });
        }
    
        const data = await groqRes.json();
        const result = data.choices?.[0]?.message?.content?.trim();
    
        if (!result) return res.status(500).json({ error: "No content returned from AI." });
    
        res.json({ result });
      } catch (err) {
        res.status(500).json({ error: "Server error: " + err.message });
      }
    });
    
    // ── Prompt builder ──
    function buildPrompt(platform, niche, contentType, tone, context) {
      const cx = context ? `\n\nAdditional context: ${context}` : "";
    
      const prompts = {
        "3 Caption Variants": `Write 3 distinctly different ${platform} captions for a ${niche} creator. Tone: ${tone}.
    
    Each caption must have:
    - A scroll-stopping first line (the hook)
    - Strategic emoji placement
    - A CTA or engagement question at the end
    - Be optimized for ${platform}'s format and character limits
    
    Make each genuinely different in structure:
    Caption 1 – Story-driven
    Caption 2 – List or tips format
    Caption 3 – Bold opinion or relatable confession
    
    After each caption add: ✦ Best for: [when to use it]${cx}`,
    
        "Video Script": `Write a complete short-form video script for ${platform} in the ${niche} niche. Tone: ${tone}.
    
    HOOK (0–3 sec): One line that stops the scroll. Make it specific and surprising.
    SETUP (3–10 sec): Context or relatable problem.
    CORE VALUE (10–45 sec): Main content with 3 clear punchy points. Include [VISUAL DIRECTION] notes in brackets.
    CTA (last 5 sec): One strong specific action for viewers.
    
    Make it natural to speak aloud. Keep sentences short.${cx}`,
    
        "Hashtag Strategy": `Build a complete hashtag strategy for a ${niche} post on ${platform}. Tone: ${tone}.
    
    GROUP 1 – Niche-specific (10 tags): Highly targeted to ${niche}
    GROUP 2 – Community hashtags (10 tags): Active communities in this space
    GROUP 3 – Broad reach (5 tags): High-traffic discovery tags
    GROUP 4 – Trending now (5 tags): Currently performing well in this niche
    
    After the lists include:
    → Optimal hashtag count for ${platform}
    → Where to place them (caption vs first comment)
    → One pro tip specific to this niche${cx}`,
    
        "7-Day Content Calendar": `Create a practical 7-day content calendar for a ${niche} creator on ${platform}. Tone: ${tone}.
    
    For each day:
    📅 Day + best posting time for ${platform}
    📱 Format: Reel/Carousel/Static/Story/etc
    🎯 Topic: Specific angle (not generic)
    🪝 Hook: Opening line to use
    💬 CTA: Specific engagement prompt
    
    Vary the formats and topics. Balance value, entertainment, and promotion. End with one weekly strategy tip.${cx}`,
    
        "5 Hook Ideas": `Generate 5 powerful scroll-stopping hooks for a ${niche} creator on ${platform}. Tone: ${tone}.
    
    Each hook should work as:
    - First line of a caption
    - On-screen text for a reel
    - Spoken opening line
    
    Format each as:
    HOOK: [The hook line]
    TYPE: [Curiosity / Controversy / Relatability / Fear / Aspiration]
    WHY IT WORKS: One sentence on the psychology behind it
    BEST FORMAT: [Reel / Carousel / Static]${cx}`,
    
        "Profile Bio": `Write 3 optimized ${platform} bio versions for a ${niche} creator. Tone: ${tone}.
    
    BIO A – Authority: Credibility-first, establishes expertise
    BIO B – Personality: Voice-forward, makes people want to follow
    BIO C – Niche-specific: Ultra-targeted, speaks directly to ideal follower
    
    Each bio must:
    - Instantly show who you help and what you offer
    - Have a clear CTA (link in bio, DM, etc)
    - Use ${platform}-appropriate formatting (line breaks, emoji)
    - Respect ${platform}'s character limit
    
    After each bio: character count estimate + who it works best for.${cx}`,
    
        "CTA Pack": `Generate 5 high-converting call-to-action variations for a ${niche} creator on ${platform}. Tone: ${tone}.
    
    CTA 1 – Urgency-based
    CTA 2 – Question (drives comments)
    CTA 3 – Community-building
    CTA 4 – Value-forward (saves/shares)
    CTA 5 – Story-driven (DMs)
    
    For each: the CTA text + where in content to place it + what metric it optimizes for.${cx}`,
    
        "10 Video Ideas": `Generate 10 specific high-potential video ideas for a ${niche} creator on ${platform}. Tone: ${tone}.
    
    For each idea:
    💡 Title / Hook line
    📈 Why it performs: algorithm + audience psychology reason
    🎬 Best format: Reel / Long-form / Shorts / Carousel
    ⚡ Effort: Easy / Medium / High
    🔍 Searchability: Low / Medium / High
    
    Prioritize ideas that are trending, searchable, and shareable. Mix evergreen and trend-driven.${cx}`,
      };
    
      return prompts[contentType] || prompts["3 Caption Variants"];
    }
    
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
      console.error("Set JWT_SECRET in .env (at least 32 characters). Server not started.");
      process.exit(1);
    }
    // Validate JWT configuration
    if (!process.env.JWT_SECRET ||
        process.env.JWT_SECRET.length < 32) {
      console.error("JWT_SECRET must be at least 32 characters.");
    }
    
// Export Express app for Vercel
module.exports = app;

// Start server only when running locally
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`SoloCreator.AI running at http://localhost:${PORT}`);
  });
}
    
    
    
