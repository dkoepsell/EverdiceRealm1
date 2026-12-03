// server/internalTurn.ts
// ---------------------------------------------------------------------------
// Lets trusted in-process callers (the Discord choice processor) drive the real
// POST /api/campaigns/:id/advance-story turn engine WITHOUT a browser session,
// so a choice tapped in Discord runs the exact same code path a web turn does.
//
// Two halves:
//   - internalTurnAuth: Express middleware attached ONLY to the advance-story
//     route. It is transparent for normal requests. When a request carries the
//     internal secret plus a user-id header, it authenticates that request as
//     that Everdice user so the existing handler runs unchanged.
//   - advanceStoryInternal: issues exactly that request to our own server over
//     loopback (127.0.0.1), reusing all global middleware and the handler's own
//     Discord auto-post (postCampaignEvent), which pushes the next beat back to
//     the channel.
//
// Security: active only when INTERNAL_TASK_SECRET is set. The secret is sent
// only on a same-host loopback request and never leaves the process. With no
// secret set the middleware is inert and advanceStoryInternal throws, so the
// feature is never silently half-wired.
// ---------------------------------------------------------------------------

import http from "http";

const SECRET_ENV = "INTERNAL_TASK_SECRET";

export function internalTurnsEnabled(): boolean {
  return !!process.env[SECRET_ENV];
}

// Route-level middleware. Runs AFTER app-level session/passport middleware, so
// setting req.user / req.isAuthenticated here wins for the handler's auth check.
// A request without the matching secret is passed through untouched.
export function internalTurnAuth(req: any, _res: any, next: any) {
  const secret = process.env[SECRET_ENV];
  if (secret && req.headers["x-everdice-internal"] === secret) {
    const uid = parseInt(String(req.headers["x-everdice-user"] ?? ""), 10);
    if (!Number.isNaN(uid)) {
      req.user = { id: uid };
      req.isAuthenticated = () => true;
      (req as any)._everdiceInternal = true;
    }
  }
  return next();
}

export interface AdvanceStoryInternalArgs {
  campaignId: number;
  userId: number; // Everdice user id (resolve from storage.getUserByDiscordId)
  choice: string;
  intent?: string;
  // A signed combat result from /combat-action ({ type: 'class_turn', token, ... }),
  // verified by trustedRollResult exactly as for a web client.
  rollResult?: unknown;
}

export interface AdvanceStoryInternalResult {
  status: number;
  body: any;
}

// Call our own advance-story endpoint as the given user. No rollResult is sent,
// so trustedRollResult() returns undefined and the engine resolves any needed
// roll server-side (correct: a Discord tap has no client to sign a roll token).
export async function advanceStoryInternal(
  args: AdvanceStoryInternalArgs,
): Promise<AdvanceStoryInternalResult> {
  return internalRequest(
    "POST",
    `/api/campaigns/${args.campaignId}/advance-story`,
    args.userId,
    { choice: args.choice, intent: args.intent, rollResult: args.rollResult },
  );
}

// Call one of the routes that carry internalTurnAuth (advance-story and the
// combat-action pair) over loopback, acting as `userId`.
export async function internalRequest(
  method: "GET" | "POST",
  path: string,
  userId: number,
  body?: unknown,
): Promise<AdvanceStoryInternalResult> {
  const secret = process.env[SECRET_ENV];
  if (!secret) {
    throw new Error(`${SECRET_ENV} is not set - internal turns are disabled`);
  }
  const port = parseInt(process.env.PORT || "3000", 10);
  const payload = body === undefined ? "" : JSON.stringify(body);

  return new Promise<AdvanceStoryInternalResult>((resolve, reject) => {
    const reqHttp = http.request(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        headers: {
          ...(payload ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } : {}),
          "x-everdice-internal": secret,
          "x-everdice-user": String(userId),
        },
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          let parsed: any = data;
          try {
            parsed = data ? JSON.parse(data) : null;
          } catch {
            /* leave body as raw text */
          }
          resolve({ status: res.statusCode ?? 0, body: parsed });
        });
      },
    );
    reqHttp.on("error", reject);
    if (payload) reqHttp.write(payload);
    reqHttp.end();
  });
}
