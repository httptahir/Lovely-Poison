// 50 built-in card templates (24 colour themes + 10 fully different layouts). Seeded into the `templates` table by `npm run migrate`.
// Admins can add / edit / disable templates later from the Admin Panel (no redeploy needed).
// style: { bg1, bg2, accent, text, font: 'script'|'serif'|'sans', pattern, glyph }
// layout: 'classic' (default) or one of the distinct card shapes below — each one is a different
// design (glass, neon, paper, frame, postcard, ticket, polaroid, cosmos, petals, editorial).
const t = (key, name, category, description, bg1, bg2, accent, text, font, pattern, glyph, sort, layout = "classic") => ({
  key, name, category, description,
  style: { bg1, bg2, accent, text, font, pattern, glyph, layout },
  sort_order: sort
});

export const TEMPLATES = [
  // Dark Romance
  t("rose-velvet", "Rose Velvet", "Dark Romance", "Deep plum with a glowing velvet rose.", "#2a1030", "#0f172a", "#e11d48", "#fff1f4", "script", "hearts", "♥", 1),
  t("midnight-poison", "Midnight Poison", "Dark Romance", "Moody violet shadows and a rose-red heart.", "#1b1033", "#07070f", "#7c3aed", "#f3eaff", "serif", "stars", "🖤", 2),
  t("black-orchid", "Black Orchid", "Dark Romance", "Ink black with champagne gold lines.", "#14121c", "#050508", "#f59e0b", "#fff6e0", "serif", "rays", "❋", 3),
  t("crimson-confession", "Crimson Confession", "Dark Romance", "Blood-red glow for a bold confession.", "#3b0a1a", "#12060c", "#e11d48", "#ffe9ee", "script", "dots", "✦", 4),

  // Love
  t("forever-yours", "Forever Yours", "Love", "Soft rose gradient, classic love letter.", "#4a1630", "#1a1030", "#fb7185", "#fff1f4", "script", "hearts", "♥", 10),
  t("love-letter", "Love Letter", "Love", "Warm parchment feel on a dark desk.", "#3a2418", "#150f10", "#f59e0b", "#fff4e0", "serif", "none", "✉", 11),
  t("heartbeat", "Heartbeat", "Love", "Pulsing neon heart on midnight.", "#1d1040", "#0b1020", "#f43f5e", "#ffeef2", "sans", "dots", "♥", 12),
  t("starlit-promise", "Starlit Promise", "Love", "A sky full of stars for a promise.", "#14194a", "#070b1f", "#a78bfa", "#eef0ff", "script", "stars", "★", 13),

  // Birthday
  t("birthday-bash", "Birthday Bash", "Birthday", "Confetti pops on a dark party floor.", "#2b1450", "#0f172a", "#f59e0b", "#fff8e6", "sans", "dots", "🎂", 20),
  t("golden-candles", "Golden Candles", "Birthday", "Warm candlelight and gold sparkle.", "#3a2410", "#120d10", "#fbbf24", "#fff7df", "script", "stars", "✦", 21),
  t("neon-party", "Neon Party", "Birthday", "Electric violet and hot pink energy.", "#210a4a", "#070617", "#c026d3", "#fdf0ff", "sans", "rays", "✧", 22),

  // Wedding
  t("wedding-vows", "Wedding Vows", "Wedding", "Ivory-gold elegance for the big day.", "#2d2438", "#14121c", "#f5d089", "#fffaf0", "serif", "none", "💍", 30),
  t("royal-union", "Royal Union", "Wedding", "Regal violet and gold crest.", "#2a1a52", "#0d0a1f", "#f59e0b", "#fff5dc", "serif", "rays", "♛", 31),
  t("blush-garden", "Blush Garden", "Wedding", "Blush petals on a dark garden night.", "#40202e", "#141018", "#f9a8d4", "#fff0f6", "script", "hearts", "❀", 32),

  // Friendship
  t("deep-friendship", "Deep Friendship", "Friendship", "Calm teal-violet for a true friend.", "#12304a", "#0b1226", "#38bdf8", "#eaf7ff", "sans", "dots", "∞", 40),
  t("bestie-sparks", "Bestie Sparks", "Friendship", "Playful gold sparks and good vibes.", "#2a1f4a", "#0f172a", "#fbbf24", "#fff9e6", "sans", "stars", "✦", 41),
  t("forever-friends", "Forever Friends", "Friendship", "Warm sunset gradient, handwritten feel.", "#4a2230", "#161024", "#fb923c", "#fff3e8", "script", "hearts", "☀", 42),

  // Anniversary
  t("anniversary-magic", "Anniversary Magic", "Anniversary", "Rose-gold glow for your story so far.", "#3d1a32", "#120f1f", "#f472b6", "#fff0f8", "script", "stars", "∞", 50),
  t("golden-years", "Golden Years", "Anniversary", "Champagne gold, timeless and rich.", "#38280f", "#120e0a", "#f59e0b", "#fff6dc", "serif", "rays", "❦", 51),
  t("moonlit-dance", "Moonlit Dance", "Anniversary", "Moon and midnight blue serenade.", "#10244a", "#080d1e", "#93c5fd", "#eef5ff", "serif", "stars", "☾", 52),

  // Secret Confessions
  t("secret-confession", "Secret Confession", "Secret Confessions", "Whispered words under velvet shadows.", "#260f3a", "#0a0614", "#8b5cf6", "#f4ecff", "script", "dots", "✉", 60),
  t("whisper", "Whisper", "Secret Confessions", "Minimal black with a single glowing line.", "#101018", "#050507", "#e11d48", "#fdf2f4", "serif", "none", "·", 61),
  t("cipher-heart", "Cipher Heart", "Secret Confessions", "Cyber-violet for a locked message.", "#0f1740", "#050816", "#22d3ee", "#e8fcff", "sans", "rays", "◈", 62),
  t("velvet-secret", "Velvet Secret", "Secret Confessions", "Deep burgundy, gold keyhole mood.", "#3a0f22", "#10060d", "#f59e0b", "#fff1e0", "script", "hearts", "🗝", 63),

  // ── 10 fully different designs (each has its own layout, not just new colours) ──
  t("aurora-glass", "Aurora Glass", "Love", "Frosted glass floating over a living aurora. Premium.", "#1b1048", "#0b2a4a", "#a78bfa", "#ffffff", "script", "none", "✦", 70, "glass"),
  t("neon-sign", "Neon Sign", "Dark Romance", "A glowing neon tube sign on a black wall. Premium.", "#12051a", "#040408", "#ff2d95", "#ffe6f4", "sans", "none", "♥", 71, "neon"),
  t("vintage-letter", "Vintage Letter", "Love", "Handwritten letter on aged lined paper with a wax seal.", "#f3e6c9", "#e2cb9b", "#9b1c31", "#3b2a1a", "script", "none", "✉", 72, "paper"),
  t("royal-gold-frame", "Royal Gold Frame", "Wedding", "Ornate gold frame with corner flourishes. Premium.", "#1a1030", "#0b0814", "#f5c765", "#fff4d6", "serif", "none", "❦", 73, "frame"),
  t("postcard-from-me", "Postcard From Me", "Friendship", "A travel postcard with stamp, postmark and address lines.", "#f7f1e3", "#eadcc0", "#e11d48", "#2b2430", "script", "none", "✿", 74, "postcard"),
  t("forever-ticket", "Forever Ticket", "Anniversary", "A cinema ticket stub: admit two, forever.", "#3a1030", "#140a24", "#f59e0b", "#fff3dc", "sans", "none", "★", 75, "ticket"),
  t("polaroid-memory", "Polaroid Memory", "Birthday", "Your first photo becomes a big instant-film polaroid. Premium.", "#2a2140", "#12101f", "#e11d48", "#2a2230", "script", "none", "📸", 76, "polaroid"),
  t("celestial", "Celestial", "Secret Confessions", "Twinkling night sky, moon and a shooting star. Premium.", "#0b1240", "#03030f", "#c4b5fd", "#eef0ff", "serif", "none", "☾", 77, "cosmos"),
  t("falling-petals", "Falling Petals", "Love", "Rose petals drift down over your words.", "#3d0f26", "#14091a", "#fb7185", "#fff0f3", "script", "none", "❀", 78, "petals"),
  t("editorial-noir", "Editorial Noir", "Dark Romance", "Magazine-cover typography: huge, minimal, confident.", "#101014", "#050507", "#f59e0b", "#f5f0e8", "serif", "none", "", 79, "editorial"),
  t("glass-sunrise", "Glass Sunrise", "Birthday", "Frosted glass over a warm sunrise gradient.", "#5a1f3a", "#c2410c", "#fcd34d", "#fff8ee", "script", "none", "☀", 80, "glass"),
  t("glass-ocean", "Glass Ocean", "Friendship", "Cool aqua glass, calm and clear.", "#073b5a", "#0f766e", "#67e8f9", "#f0feff", "sans", "none", "≈", 81, "glass"),
  t("neon-violet", "Neon Violet", "Birthday", "Electric violet tubes on midnight.", "#10062a", "#030308", "#a855f7", "#f5eaff", "sans", "none", "✦", 82, "neon"),
  t("neon-cyan", "Neon Cyan", "Friendship", "Cyber cyan sign, arcade energy.", "#041622", "#020509", "#22d3ee", "#e6fcff", "sans", "none", "◈", 83, "neon"),
  t("old-love-letter", "Old Love Letter", "Anniversary", "Sepia paper, ink and a crimson seal.", "#efdcb4", "#d9bd86", "#7f1d1d", "#35240f", "script", "none", "❦", 84, "paper"),
  t("pressed-flowers", "Pressed Flowers", "Wedding", "Soft ivory paper with a botanical feel.", "#f6efe2", "#e7dcc3", "#be185d", "#3a2a2f", "serif", "none", "✿", 85, "paper"),
  t("emerald-frame", "Emerald Frame", "Wedding", "Emerald and gold, ornate and regal.", "#06281f", "#030f0b", "#fbbf24", "#f0fff6", "serif", "none", "❦", 86, "frame"),
  t("rose-gold-frame", "Rose Gold Frame", "Anniversary", "Rose-gold border, blush night.", "#2f1424", "#0f0810", "#fda4af", "#fff1f3", "script", "none", "♥", 87, "frame"),
  t("beach-postcard", "Beach Postcard", "Friendship", "Sunny postcard from somewhere far away.", "#fdf4dc", "#f4e0aa", "#0ea5e9", "#233040", "script", "none", "☀", 88, "postcard"),
  t("paris-postcard", "Paris Postcard", "Love", "Greetings from the city of love.", "#f4ecee", "#e5d3d8", "#be123c", "#2a1f26", "serif", "none", "♡", 89, "postcard"),
  t("midnight-ticket", "Midnight Ticket", "Dark Romance", "Black-and-red ticket for one last dance.", "#220a14", "#0a0306", "#ef4444", "#ffeef0", "sans", "none", "★", 90, "ticket"),
  t("birthday-ticket", "Birthday Ticket", "Birthday", "Golden ticket to the best day of the year.", "#3b2a08", "#150e03", "#fbbf24", "#fffbe6", "sans", "none", "🎂", 91, "ticket"),
  t("summer-polaroid", "Summer Polaroid", "Friendship", "Sunny snapshot with a handwritten note.", "#3a2a1a", "#150f0a", "#f97316", "#2b2118", "script", "none", "📸", 92, "polaroid"),
  t("galaxy-wish", "Galaxy Wish", "Birthday", "Make a wish under a violet galaxy.", "#1d0b46", "#05030f", "#e879f9", "#fbefff", "script", "none", "★", 93, "cosmos"),
  t("cherry-blossom", "Cherry Blossom", "Love", "Soft pink petals falling slowly.", "#4a1a30", "#1a0b16", "#f9a8d4", "#fff0f7", "script", "none", "❀", 94, "petals"),
  t("magazine-red", "Magazine Red", "Love", "Bold editorial typography with a red accent.", "#16090c", "#060203", "#ef4444", "#fff2f2", "serif", "none", "", 95, "editorial")
];
