// runroutes.mjs — the loopback routes of a run on a stock's website (runs.mjs), the
// same for every stock: POST <base><job> starts it and answers { runId } at once,
// GET <base>progress?runId=… shows it, POST <base>cancel | show | close.
// Privacy (RULE 20): the helper's log sees method, status and bytes only — never a
// file name, a title or anything of the account.

const MAX_BODY = 65536;

/** A request body that is a JSON object, else null. */
export function parsedBody(text) {
  try {
    const value = typeof text === "string" ? JSON.parse(text) : null;
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/** Starts one of the jobs; `parse` says what the request may ask for. */
async function begin(runs, parse, text, reply) {
  const asked = parse(text);
  if (!asked.ok) return reply(400, { ok: false, code: "bad-request", reason: asked.reason });
  const run = runs.start(asked.want);
  if (!run.ok) return reply(409, { ok: false, code: run.code, reason: run.reason, runId: run.runId });
  return reply(200, { ok: true, runId: run.runId });
}

const runIdOf = (raw) => (typeof raw?.runId === "string" ? raw.runId : "");

/** `starts` = { <path>: parse(text) → { ok, want } | { ok: false, reason } }; `maxBody` for a start with a long list. */
export function runRoutes(runs, base, starts, maxBody = MAX_BODY) {
  const presses = {
    cancel: (text) => ({ cancelled: runs.cancel(runIdOf(parsedBody(text))) }),
    show: async () => ({ shown: await runs.front() }),
    close: () => ({ closed: runs.close() }),
  };
  return async (req, res, url, { readBody, json }) => {
    const reply = (status, body) => json(res, status, body);
    const what = url.slice(base.length);
    if (req.method === "GET" && what === "progress") {
      const runId = new URL(String(req.url ?? "/"), "http://127.0.0.1").searchParams.get("runId") ?? "";
      return reply(200, { ok: true, busy: runs.busy(), run: runs.look(runId) });
    }
    if (req.method !== "POST") return reply(404, { reason: "not found" });
    if (Object.hasOwn(starts, what)) return begin(runs, starts[what], await readBody(req, maxBody), reply);
    if (Object.hasOwn(presses, what)) return reply(200, { ok: true, ...await presses[what](await readBody(req, MAX_BODY)) });
    return reply(404, { reason: "not found" });
  };
}
