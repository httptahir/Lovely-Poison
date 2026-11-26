import { config } from "../config.js";

const W = {
  Birthday: {
    romantic: [
      "Happy Birthday, {name}. Another year around the sun, and I still thank my luck that I get to share it with you. May your day glow as warmly as you make my life feel. — {sender}",
      "{name}, today the world celebrates the day it got you. I celebrate it every day. Happy Birthday, my favourite person. — {sender}"
    ],
    warm: [
      "Happy Birthday, {name}! Wishing you a day full of laughter, good people and everything your heart has been quietly hoping for. — {sender}",
      "Another year of you, {name} — the world is better for it. May this birthday be gentle, golden and unforgettable. — {sender}"
    ],
    playful: [
      "Happy Birthday, {name}! You're not getting older, you're getting more legendary. Cake first, questions later. — {sender}",
      "{name}, it's your day — eat the cake, ignore the calories, and blame me for any dancing. Happy Birthday! — {sender}"
    ],
    poem: [
      "Candles glow and wishes rise,\nA little sparkle in your eyes.\nOne more year, one more start —\nHappy Birthday, {name}, from my heart.\n— {sender}"
    ]
  },
  Love: {
    romantic: [
      "{name}, loving you is the easiest and most magical thing I have ever done. You are my sweetest addiction and my safest place. — {sender}",
      "Some people look for a home in a place. I found mine in you, {name}. Every day with you feels like a gentle miracle. — {sender}"
    ],
    warm: [
      "{name}, thank you for being exactly who you are. You make ordinary days feel like something worth remembering. — {sender}",
      "If I could wrap a feeling in an envelope, {name}, it would be this: I'm so grateful you're mine. — {sender}"
    ],
    playful: [
      "{name}, you're my favourite notification, my best distraction and my worst habit to break. Obsessed with you. — {sender}",
      "Hey {name}, just a reminder that you're stuck with me. Forever. No refunds. — {sender}"
    ],
    poem: [
      "In every crowd, my eyes find you,\nIn every dream, you're waiting too.\nMy softest word, my loudest part —\n{name}, you are my heart.\n— {sender}"
    ]
  },
  Wedding: {
    romantic: [
      "{name}, today two stories become one. May your love be deep, your home be warm and your years be endlessly golden. With all my love, {sender}",
      "Wishing {name} a lifetime of love that grows stronger with every sunrise. Congratulations on your beautiful beginning. — {sender}"
    ],
    warm: [
      "Congratulations, {name}! May your marriage be filled with laughter, patience and a thousand small joys. — {sender}",
      "What a beautiful day for a beautiful love. {name}, wishing you happiness today and always. — {sender}"
    ],
    playful: [
      "{name}, you found your person — now the real adventure (and the arguments over the blanket) begins. Congratulations! — {sender}"
    ],
    poem: [
      "Two hearts, one vow, a lifelong song,\nA love that makes the weak ones strong.\nMay every year bring more to share —\nCongratulations, {name}, with love and prayer.\n— {sender}"
    ]
  },
  Friendship: {
    romantic: [
      "{name}, some friends become family. You are one of them. Thank you for every memory and every one still to come. — {sender}"
    ],
    warm: [
      "{name}, thank you for being the kind of friend who stays. My life is brighter because you're in it. — {sender}",
      "To {name}: through every season, you've been the steady light. I'm so grateful for you. — {sender}"
    ],
    playful: [
      "{name}, you're the friend I'd share my last fries with — and that's basically a marriage vow. Never change. — {sender}",
      "Hey {name}, you're stuck with me for life. Hope that's okay! — {sender}"
    ],
    poem: [
      "Through laughs and storms and late-night calls,\nYou've been my light when darkness falls.\nA friend like you is rare and true —\nThank you, {name}, for being you.\n— {sender}"
    ]
  },
  Anniversary: {
    romantic: [
      "{name}, every year with you is my favourite chapter. Thank you for loving me in every season. Happy Anniversary. — {sender}",
      "Time flies, but what we have only deepens. Happy Anniversary, {name} — still choosing you, always. — {sender}"
    ],
    warm: [
      "Happy Anniversary, {name}. Look how far we've come, and how beautiful the road still is. — {sender}"
    ],
    playful: [
      "Happy Anniversary, {name}! Another year of me being right and you being nice about it. I love you. — {sender}"
    ],
    poem: [
      "A year, another, hand in hand,\nOur story written in golden sand.\nThrough all the days, my love is true —\nHappy Anniversary, {name}, I choose you.\n— {sender}"
    ]
  },
  "Dark Romance": {
    romantic: [
      "Even in the shadows, your light is all I see, {name}. Bound by fate and lovely poison — forever yours. — {sender}",
      "{name}, you are my beautiful obsession. I'd walk through midnight just to find your voice. — {sender}"
    ],
    warm: [
      "In a world of noise, {name}, you are the quiet I was searching for. Stay. — {sender}"
    ],
    playful: [
      "{name}, you're dangerously addictive and I have zero plans to recover. — {sender}"
    ],
    poem: [
      "Velvet night and a rose-red sky,\nYou are the spell I can't deny.\nA lovely poison, sweet and deep —\n{name}, you are mine to keep.\n— {sender}"
    ]
  },
  default: {
    romantic: [
      "{name}, there are things I haven't said out loud — so I'm writing them here: you matter more than you know. — {sender}"
    ],
    warm: [
      "Dear {name}, this small note carries a big thank-you. I hope it brightens your day. — {sender}"
    ],
    playful: [
      "Psst, {name}. This is your sign that someone is thinking about you and smiling. — {sender}"
    ],
    poem: [
      "Words can wander, hearts can stay,\nThis one's for you, {name}, today.\nA little note, a little spark —\nA small light for the dark.\n— {sender}"
    ]
  }
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function builtinWish({ recipientName, senderName, occasion, style }) {
  const key = Object.keys(W).find((k) => k.toLowerCase() === occasion.toLowerCase()) || "default";
  const bucket = W[key][style] || W[key].warm;
  return pick(bucket)
    .replaceAll("{name}", recipientName)
    .replaceAll("{sender}", senderName || "")
    .replace(/\s*—\s*$/, "")
    .trim();
}

async function ollamaWish(input) {
  const res = await fetch(`${config.ollamaUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({
      model: config.ollamaModel,
      stream: false,
      messages: [
        {
          role: "system",
          content:
            "You write short, original greeting-card " +
            (input.style === "poem" ? "poems (4 to 8 lines)" : "wishes (under 100 words)") +
            ". Plain text only. No HTML, no markdown, no preamble."
        },
        {
          role: "user",
          content:
            `Occasion: ${input.occasion}\nRecipient: ${input.recipientName}\n` +
            `Sender: ${input.senderName || "me"}\nStyle: ${input.style}`
        }
      ]
    })
  });
  if (!res.ok) throw new Error("Model request failed");
  const data = await res.json();
  const out = data?.message?.content?.trim();
  if (!out) throw new Error("Empty model output");
  return out.slice(0, 1500);
}

async function geminiWish(input) {
  const kind = input.style === "poem" ? "poem (4 to 8 short lines)" : "wish (under 100 words)";
  const prompt =
    `Write one original greeting-card ${kind}. Plain text only: no markdown, no quotes, no preamble.\n` +
    `Occasion: ${input.occasion}\nRecipient: ${input.recipientName}\nSender: ${input.senderName || "me"}\n` +
    `Tone: ${input.style}. If the recipient's name looks Urdu/Hindi, a gentle Roman-Urdu touch is welcome.`;
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": config.geminiApiKey },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    }
  );
  if (!res.ok) throw new Error(`Gemini returned ${res.status}`);
  const data = await res.json();
  const out = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("").trim();
  if (!out) throw new Error("Empty Gemini output");
  return out.replace(/<[^>]*>/g, "").slice(0, 1500);
}

export const aiProvider = () => (config.geminiApiKey ? "gemini" : config.ollamaModel ? "ollama" : "builtin");

/** Gemini (if GEMINI_API_KEY is set) → local Ollama (if OLLAMA_MODEL is set) → built-in writer. */
export async function generateWish(input) {
  if (config.geminiApiKey) {
    try {
      return { wish: await geminiWish(input), source: "gemini" };
    } catch (err) {
      console.warn("Gemini unavailable, falling back:", err.message);
    }
  }
  if (config.ollamaModel) {
    try {
      return { wish: await ollamaWish(input), source: "ollama" };
    } catch (err) {
      console.warn("Ollama unavailable, using built-in writer:", err.message);
    }
  }
  return { wish: builtinWish(input), source: "builtin" };
}
