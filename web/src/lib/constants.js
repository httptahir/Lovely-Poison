export const OCCASIONS = [
  "Birthday", "Love", "Wedding", "Friendship", "Anniversary", "Dark Romance", "Custom Secret"
];
export const OCCASION_ICONS = ["🎂", "♥", "💍", "∞", "✦", "🖤", "✉"];

export const BOXES = [
  { id: "royal-envelope", name: "Royal Velvet Envelope", note: "Burgundy velvet with a wax seal" },
  { id: "ivory-envelope", name: "Ivory & Gold Envelope", note: "Cream paper, golden heart seal" },
  { id: "velvet-box", name: "Velvet Red Gift Box", note: "Golden ribbons and a lifting lid" },
  { id: "neon-box", name: "Neon Cyberpunk Box", note: "Glowing violet edges" },
  { id: "glass-box", name: "Glassmorphism Box", note: "Frosted glass with a soft glow" },
  { id: "treasure-chest", name: "Treasure Chest", note: "Golden bands, lid swings open" },
  { id: "stage-curtain", name: "Theatre Curtain", note: "Velvet curtains part on stage" },
  { id: "heart-locket", name: "Heart Locket", note: "A golden heart opens in two" },
  { id: "love-scroll", name: "Love Scroll", note: "Parchment unrolls with a ribbon" },
  { id: "rose-bloom", name: "Blooming Rose", note: "Petals open to reveal the card" },
  { id: "love-book", name: "Storybook", note: "A hardcover opens its first page" },
  { id: "magic-door", name: "Magic Door", note: "An arched door opens into light" },
  { id: "star-jar", name: "Jar of Stars", note: "Lid lifts, stars float up" }
];

export const VIBES = [
  { id: "rose", name: "Velvet Rose", color: "#E11D48" },
  { id: "violet", name: "Electric Violet", color: "#7C3AED" },
  { id: "gold", name: "Champagne Gold", color: "#F59E0B" },
  { id: "ocean", name: "Deep Ocean", color: "#0EA5E9" },
  { id: "emerald", name: "Emerald Night", color: "#10B981" },
  { id: "sunset", name: "Sunset Orange", color: "#F97316" },
  { id: "blush", name: "Blush Pink", color: "#F472B6" },
  { id: "lavender", name: "Soft Lavender", color: "#A78BFA" },
  { id: "crimson", name: "Dark Crimson", color: "#B91C1C" },
  { id: "mint", name: "Fresh Mint", color: "#34D399" },
  { id: "fuchsia", name: "Cosmic Fuchsia", color: "#D946EF" },
  { id: "silver", name: "Moon Silver", color: "#CBD5E1" },
  { id: "peach", name: "Warm Peach", color: "#FDBA74" },
  { id: "teal", name: "Midnight Teal", color: "#14B8A6" }
];

/** A vibe is either a preset id or a custom "#rrggbb" colour picked by the user. */
export const vibeColor = (vibe) =>
  /^#[0-9a-f]{6}$/i.test(vibe || "") ? vibe : (VIBES.find((v) => v.id === vibe) || VIBES[0]).color;

export const MUSIC = [
  { id: "", name: "No music" },
  { id: "preset:velvet", name: "Velvet Night — slow & romantic" },
  { id: "preset:golden", name: "Golden Hour — warm & hopeful" },
  { id: "preset:moonlit", name: "Moonlit Waltz — dreamy" }
];

export const FALLBACK_STYLE = {
  bg1: "#2a1030", bg2: "#0f172a", accent: "#e11d48", text: "#fff1f4",
  font: "script", pattern: "hearts", glyph: "♥"
};

export const EMPTY_CARD = {
  recipientName: "", senderName: "", occasion: "Love", message: "",
  secretType: "none", secretMessage: "", secretHint: "", secretAnswer: "",
  templateKey: "rose-velvet", boxStyle: "royal-envelope", vibe: "rose",
  mediaUrls: [], photoLayout: "polaroid", audioUrl: "",
  openAt: null, fontKey: "classic", stickers: [], voiceUrl: "", alias: ""
};
export const FONTS = [["classic", "Classic"], ["script", "Script"], ["serif", "Elegant"], ["modern", "Modern"], ["hand", "Handwritten"]];
export const STICKERS = ["❤️", "🌹", "✨", "🎂", "🎁", "🌙", "⭐", "🦋", "🕊️", "🍫", "🥂", "💍"];
