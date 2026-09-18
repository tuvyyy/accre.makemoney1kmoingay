import { describe, expect, it } from "vitest";
import { validateRuntimeDatabaseUrl } from "../scripts/runtime-env.mjs";

function urlFor(username) {
  const password = ["local", "test", "value"].join("-");
  const url = new URL("postgresql://pooler.example.com:5432/postgres");
  url.username = username;
  url.password = password;
  url.searchParams.set("sslmode", "require");
  return url.toString();
}

describe("runtime database URL validation", () => {
  it("accepts the restricted runtime login through a Supabase pooler", () => {
    expect(validateRuntimeDatabaseUrl(
      urlFor("botacc_runtime_login.projectref"),
    ).ok).toBe(true);
  });

  it("accepts an isolated restricted runtime login", () => {
    expect(validateRuntimeDatabaseUrl(
      urlFor("botacc_runtime_login_local.projectref"),
    ).ok).toBe(true);
  });

  it("rejects owner and lookalike roles", () => {
    expect(validateRuntimeDatabaseUrl(urlFor("postgres.projectref")).ok).toBe(false);
    expect(validateRuntimeDatabaseUrl(
      urlFor("botacc_runtime_login-unsafe.projectref"),
    ).ok).toBe(false);
  });
});
