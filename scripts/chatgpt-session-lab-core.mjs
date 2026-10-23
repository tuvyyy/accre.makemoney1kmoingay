import { createHmac } from "node:crypto";

// Experimental evidence only: these field names are not a documented OpenAI API.
// Never turn a candidate from this probe into an authorized production action.
const listKeys = new Set(["sessions", "active_sessions", "activeSessions"]);
const idKeys = ["session_id", "sessionId", "session_uuid", "id"];
const currentKeys = ["is_current", "isCurrent", "is_current_session", "isCurrentSession", "current"];
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

export function inspectSessionMetadata(payload, runSecret) {
  const snapshots = [];
  const shapes = new Set();
  const visit = (value, depth = 0) => {
    if (!isObject(value) || depth > 4) return;
    for (const [key, child] of Object.entries(value)) {
      if (listKeys.has(key) && Array.isArray(child) && child.length <= 500) {
        const ids = [];
        const current = [];
        let complete = child.length > 0;
        let consistent = true;
        let idField;
        let currentField;
        for (const row of child) {
          if (!isObject(row)) { complete = false; continue; }
          // Only property NAMES are retained; no emails, row text, or tokens.
          shapes.add(Object.keys(row).filter((name) => /^[a-zA-Z_][a-zA-Z_0-9]{0,47}$/.test(name)).sort().join(","));
          const rowIdField = idKeys.find((name) => typeof row[name] === "string" && row[name].length >= 1 && row[name].length <= 1024);
          const rowCurrentField = currentKeys.find((name) => typeof row[name] === "boolean");
          if (!rowIdField || !rowCurrentField) { complete = false; continue; }
          if (idField && (rowIdField !== idField || rowCurrentField !== currentField)) consistent = false;
          idField = rowIdField;
          currentField = rowCurrentField;
          const digest = createHmac("sha256", runSecret).update(row[rowIdField]).digest("hex");
          ids.push(digest);
          if (row[rowCurrentField]) current.push(digest);
        }
        const distinct = new Set(ids);
        // Missing fields, duplicate IDs, or ambiguous current rows fail closed.
        if (complete && consistent && distinct.size === ids.length && current.length === 1) {
          snapshots.push({ ids, current: current[0], fields: `${key}.${idField}/${currentField}` });
        }
      } else if (isObject(child)) {
        visit(child, depth + 1);
      }
    }
  };
  visit(payload);
  return { snapshots, shapes: [...shapes].slice(0, 10) };
}

export function assessCandidates(observations) {
  const a = observations.A;
  const b = observations.B;
  const owner = observations.OWNER;
  if (!a || !b || !owner) return { state: "INCONCLUSIVE", reason: "MISSING_OBSERVATIONS" };
  if (new Set([a.current, b.current, owner.current]).size !== 3) {
    return { state: "INCONCLUSIVE", reason: "IDENTIFIER_NOT_UNIQUE_PER_CONTEXT" };
  }
  if (a.fields !== b.fields || a.fields !== owner.fields) {
    return { state: "INCONCLUSIVE", reason: "INCONSISTENT_FIELDS" };
  }
  // Require all three viewers to see the same set of session identifiers.
  // A list from a different account or scope cannot supply a mapping.
  const ids = [...owner.ids].sort().join(",");
  if ([a, b].some((item) => [...item.ids].sort().join(",") !== ids)) {
    return { state: "INCONCLUSIVE", reason: "DIFFERENT_SESSION_LISTS" };
  }
  return {
    state: "CANDIDATE_ONLY",
    reason: "DISTINCT_CURRENT_IDS_VISIBLE_IN_SAME_LIST",
    candidates: { A: a.current, B: b.current, OWNER: owner.current },
  };
}
