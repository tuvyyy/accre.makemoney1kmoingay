import "server-only";

export function isDevAdminAuthBypassEnabled(
  nodeEnv = process.env.NODE_ENV,
  flag = process.env.DEV_BYPASS_ADMIN_AUTH,
) {
  return nodeEnv === "development" && flag === "true";
}
