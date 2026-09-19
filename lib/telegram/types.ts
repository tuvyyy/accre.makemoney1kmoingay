export type TelegramUser = {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
};

export type TelegramChat = {
  id: number;
  type?: string;
};

export type TelegramMessage = {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  text?: string;
  caption?: string;
  photo?: Array<{
    file_id: string;
    file_unique_id?: string;
    width?: number;
    height?: number;
    file_size?: number;
  }>;
  animation?: {
    file_id: string;
    file_unique_id?: string;
    width?: number;
    height?: number;
    duration?: number;
  };
  reply_markup?: TelegramReplyMarkup;
};

export type TelegramCallbackQuery = {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
};

export type TelegramUpdate = {
  update_id?: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
};

type CallbackKeyboardButton = {
  text: string;
  callback_data: string;
  url?: never;
  copy_text?: never;
};

type UrlKeyboardButton = {
  text: string;
  url: string;
  callback_data?: never;
  copy_text?: never;
};

type CopyTextKeyboardButton = {
  text: string;
  copy_text: { text: string };
  callback_data?: never;
  url?: never;
};

type KeyboardButtonPresentation = {
  style?: "danger" | "success" | "primary";
  icon_custom_emoji_id?: string;
};

export type InlineKeyboardButton =
  | (CallbackKeyboardButton & KeyboardButtonPresentation)
  | (UrlKeyboardButton & KeyboardButtonPresentation)
  | (CopyTextKeyboardButton & KeyboardButtonPresentation);

export type InlineKeyboardMarkup = {
  inline_keyboard: InlineKeyboardButton[][];
};

export type ReplyKeyboardButton = {
  text: string;
} & KeyboardButtonPresentation;

export type ReplyKeyboardMarkup = {
  keyboard: ReplyKeyboardButton[][];
  resize_keyboard?: boolean;
  is_persistent?: boolean;
  input_field_placeholder?: string;
};

export type TelegramReplyMarkup = InlineKeyboardMarkup | ReplyKeyboardMarkup;

export type TelegramApiResponse<T> = {
  ok: boolean;
  result?: T;
  error_code?: number;
  description?: string;
};
