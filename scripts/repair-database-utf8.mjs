import postgres from "postgres";
import { loadLocalEnv, validateRuntimeDatabaseUrl } from "./runtime-env.mjs";

const cp1252Reverse = new Map([
  [0x0102, 0xc3], [0x0103, 0xe3],
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84],
  [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87], [0x02c6, 0x88],
  [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c],
  [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92], [0x201c, 0x93],
  [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b],
  [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
]);
const databasePattern = [
  "\u00c2[\u0080-\u00bf]", "\u00c3[\u0080-\u00bf]",
  "\u00c4[\u0080-\u00bf\u2018\u2019\u201a\u201e]", "\u00c5[\u0080-\u00bf]",
  "\u00c6[\u0080-\u00bf]", "\u00e1[\u00ba\u00bb]",
  "\u00e2[\u20ac\u2020\u2022\u2122\u0153\u017e\u2013\u2014\u2018\u2019\u201c\u201d]",
  "\u0102[\u00a0\u00a1\u00aa\u00ac\u00b2\u00b3\u00b4\u00ba\u00bd]", "\ufffd",
].join("|");
const mojibake = new RegExp(databasePattern, "u");
const mojibakeGlobal = new RegExp(databasePattern, "gu");

function score(value) {
  return (value.match(mojibakeGlobal) ?? []).length;
}

function encodeLegacy(value) {
  const bytes = [];
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (cp1252Reverse.has(codePoint)) bytes.push(cp1252Reverse.get(codePoint));
    else if (codePoint <= 0xff) bytes.push(codePoint);
    else return null;
  }
  return Buffer.from(bytes);
}

function repairToken(token) {
  let current = token;
  for (let pass = 0; pass < 3 && mojibake.test(current); pass += 1) {
    const encoded = encodeLegacy(current);
    if (!encoded) break;
    const candidate = encoded.toString("utf8");
    if (candidate.includes("\ufffd") || score(candidate) >= score(current)) break;
    current = candidate;
  }
  return current;
}

function repair(value) {
  if (typeof value !== "string") return value;
  return value.split(/([ \t\r\n]+)/).map(repairToken).join("");
}

loadLocalEnv();
const validation = validateRuntimeDatabaseUrl(process.env.DATABASE_URL);
if (!validation.ok) throw new Error(validation.reason);

const write = process.argv.includes("--write");
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false, ssl: "require" });
try {
  const rows = await sql`select id, name, description from public.shop_products`;
  const databaseMatches = await sql`
    select
      substring(coalesce(name, '') from ${databasePattern}) as name_match,
      substring(coalesce(description, '') from ${databasePattern}) as description_match
    from public.shop_products
    where coalesce(name, '') ~ ${databasePattern} or coalesce(description, '') ~ ${databasePattern}
  `;
  const matchCodePoints = databaseMatches.flatMap((row) => [row.name_match, row.description_match])
    .filter(Boolean)
    .map((value) => [...value].map((character) => `U+${character.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`).join(" "));
  const candidates = rows.map((row) => ({
    id: row.id,
    name: repair(row.name),
    description: repair(row.description),
    originalName: row.name,
    originalDescription: row.description,
  }));
  const suspicious = candidates.filter((row) => score(row.originalName ?? "") > 0 || score(row.originalDescription ?? "") > 0);
  const updates = candidates.filter((row) => row.name !== row.originalName || row.description !== row.originalDescription);

  const unresolved = candidates.filter((row) => score(row.name ?? "") > 0 || score(row.description ?? "") > 0);
  console.log(`Suspicious shop_products rows: ${suspicious.length}`);
  console.log(`Database regex matches: ${JSON.stringify([...new Set(matchCodePoints)])}`);
  console.log(`Repairable shop_products rows: ${updates.length}`);
  console.log(`Rows still suspicious after repair: ${unresolved.length}`);
  if (unresolved.length) throw new Error("Refusing to write because some repaired values remain suspicious");

  if (!write) {
    console.log("Dry run only. Re-run with --write to update the database.");
  } else {
    await sql.begin(async (transaction) => {
      for (const row of updates) {
        await transaction`
          update public.shop_products
          set name = ${row.name}, description = ${row.description}
          where id = ${row.id}
        `;
      }
    });
    console.log(`Repaired shop_products rows: ${updates.length}`);
  }
} finally {
  await sql.end({ timeout: 1 }).catch(() => undefined);
}
