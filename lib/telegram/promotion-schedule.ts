const PROMOTION_TIME_ZONE = "Asia/Ho_Chi_Minh";

type LocalClock = {
  date: string;
  hour: number;
  minute: number;
};

export type TelegramPromotionSlot = {
  key: string;
  notificationsThisHour: 1 | 2;
  slot: 1 | 2;
};

function localClock(now: Date): LocalClock {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PROMOTION_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) => (
    parts.find((part) => part.type === type)?.value ?? ""
  );

  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    hour: Number(value("hour")),
    minute: Number(value("minute")),
  };
}

/**
 * Repeating three-hour cadence: 2 notifications, then 1, then 2.
 * Two-notification hours are split into half-hour slots. The database dedupe
 * key makes frequent worker polling safe and guarantees at most one send per slot.
 */
export function telegramPromotionSlot(now = new Date()): TelegramPromotionSlot {
  const clock = localClock(now);
  const notificationsThisHour: 1 | 2 = clock.hour % 3 === 1 ? 1 : 2;
  const slot: 1 | 2 = notificationsThisHour === 2 && clock.minute >= 30 ? 2 : 1;
  const hour = String(clock.hour).padStart(2, "0");

  return {
    key: `${clock.date}T${hour}:slot-${slot}-of-${notificationsThisHour}`,
    notificationsThisHour,
    slot,
  };
}
