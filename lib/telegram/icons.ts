export const TELEGRAM_CUSTOM_EMOJI_IDS = {
  available: "5255881578969574929",
  celebrate: "5208541126583136130",
  contact: "5190859184312167965",
  details: "5458382591121964689",
  disabled: "5420146464380692244",
  fire: "5463154755054349837",
  greeting: "5440431182602842059",
  price: "5346123450358444391",
  product: "5201873494798776013",
  stock: "5357157569234216891",
  support: "5456371000239212004",
  unavailable: "5188187560035234546",
  updating: "5233246225146332642",
  warranty: "5456371000239212004",
} as const;

export function telegramCustomEmoji(customEmojiId: string, fallbackEmoji: string) {
  return `<tg-emoji emoji-id="${customEmojiId}">${fallbackEmoji}</tg-emoji>`;
}

export const TELEGRAM_ICONS = {
  available: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.available, "✅"),
  celebrate: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.celebrate, "🎉"),
  contact: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.contact, "💬"),
  details: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.details, "📋"),
  disabled: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.disabled, "⏸️"),
  fire: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.fire, "🔥"),
  greeting: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.greeting, "👋"),
  price: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.price, "💵"),
  product: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.product, "🛍️"),
  stock: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.stock, "📦"),
  support: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.support, "🛟"),
  unavailable: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.unavailable, "⛔️"),
  updating: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.updating, "🔄"),
  warranty: telegramCustomEmoji(TELEGRAM_CUSTOM_EMOJI_IDS.warranty, "🛡️"),
} as const;

// Plain Unicode works across Telegram clients without requiring Premium emoji.
export const TELEGRAM_MOODS = {
  welcome: "(づ ◕‿◕)づ",
  browse: "ʕ ᵔᴥᵔ ʔ",
  confirm: "ฅ (• ɪ •) ฅ",
  waiting: "(｡•́‿•̀｡)",
  success: "(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧",
  support: "(´ (00) ˋ)",
  empty: "(｡•́︿•̀｡)",
} as const;

export const TELEGRAM_SECTION_MARK = "୨୧";

export const TELEGRAM_LINE_ICONS = {
  status: "◇",
  stock: "□",
} as const;

export const TELEGRAM_DELIVERY_ICONS = {
  success: "✦",
  replacement: "↺",
  order: "⌗",
  product: "◇",
  account: "○",
  password: "⌘",
  twoFactor: "✧",
  text: "≡",
  link: "↗",
  note: "✎",
  content: "□",
  thanks: "❀",
  home: "⌂",
} as const;

export function stripTelegramCustomEmoji(value: string) {
  return value.replace(/<tg-emoji\s+emoji-id="\d+">([^<]+)<\/tg-emoji>/g, "$1");
}
