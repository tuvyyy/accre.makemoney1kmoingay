export const VISITOR_SESSION_IDLE_MS = 30 * 60 * 1000;

export function canReuseVisitorSession(
  session: { visitorId: string; lastSeenAt: Date; endedAt: Date | null } | null,
  visitorId: string,
  now: Date,
) {
  return Boolean(
    session
      && session.visitorId === visitorId
      && session.endedAt == null
      && now.getTime() - session.lastSeenAt.getTime() <= VISITOR_SESSION_IDLE_MS,
  );
}
