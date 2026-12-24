import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  NoTokenNow,
  type Renewal,
  type Renew,
  type Token,
  type Tokens,
  SessionTokens,
} from "../../app/.server/identity/renewal";
import { Session, Sessions } from "../../app/.server/identity/sessions";

const REQUEST_ID = "7d1f3c0e-6f0b-4c38-9a55-0d6f3c1e2b4a";
const START = 1_000_000;
const SECOND = 1000;
const MINUTE = 60 * SECOND;

let now = START;
/** What was logged. */
let output = "";

beforeEach(() => {
  now = START;
  output = "";
  vi.spyOn(process.stdout, "write").mockImplementation((text) => {
    output += String(text);
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function lines(): Record<string, unknown>[] {
  return output
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

/** Tokens that end so long from now on. */
function tokensOf(
  mark: string,
  {
    access = 5 * MINUTE,
    refresh = 30 * MINUTE,
  }: { access?: number; refresh?: number | null } = {},
): Tokens {
  const token = (kind: string, lives: number): Token => ({
    value: `${kind}-${mark}`,
    endsAt: now + lives,
  });
  return {
    access: token("access", access),
    refresh: refresh === null ? null : token("refresh", refresh),
  };
}

/** A renewal ends as the test says. The last outcome counts for all that follow. */
function renewing(...renewals: Renewal[]) {
  const renew = vi.fn<Renew>();
  for (const renewal of renewals.slice(0, -1))
    renew.mockResolvedValueOnce(renewal);
  const last = renewals.at(-1);
  if (last !== undefined) renew.mockResolvedValue(last);
  return renew;
}

const sessionTokens = (tokens: Tokens, renew: Renew = renewing()) =>
  new SessionTokens(tokens, renew, () => now);

describe("an access token", () => {
  test("is used as it is with 60 seconds left, and renewed first a millisecond later", async () => {
    const renew = renewing({ outcome: "renewed", tokens: tokensOf("2") });
    const tokens = sessionTokens(tokensOf("1"), renew);

    now = START + 4 * MINUTE;
    expect(await tokens.accessToken(REQUEST_ID)).toBe("access-1");
    expect(renew).not.toHaveBeenCalled();

    now += 1;
    expect(await tokens.accessToken(REQUEST_ID)).toBe("access-2");
    expect(renew.mock.calls.map(([refresh]) => refresh)).toEqual(["refresh-1"]);
    expect(lines()).toMatchObject([
      {
        level: "info",
        event: "session.renewed",
        request_id: REQUEST_ID,
        why: null,
      },
    ]);
  });

  test("is renewed once for everyone, and nobody gets the old one meanwhile", async () => {
    const answer = Promise.withResolvers<Renewal>();
    const renew = vi.fn<Renew>().mockReturnValue(answer.promise);
    const tokens = sessionTokens(tokensOf("1", { access: 30 * SECOND }), renew);
    const waiting = [1, 2, 3].map(() => tokens.accessToken(REQUEST_ID));
    // The old one still has time left.
    now += 10 * SECOND;
    waiting.push(tokens.accessToken(REQUEST_ID, "access-1"));

    answer.resolve({ outcome: "renewed", tokens: tokensOf("2") });

    expect(await Promise.all(waiting)).toEqual(Array(4).fill("access-2"));
    expect(renew).toHaveBeenCalledOnce();
  });

  test("that the API has refused is renewed, whatever its age", async () => {
    const renew = renewing({ outcome: "renewed", tokens: tokensOf("2") });
    const tokens = sessionTokens(tokensOf("1"), renew);

    expect(await tokens.accessToken(REQUEST_ID, "access-1")).toBe("access-2");
    expect(renew).toHaveBeenCalledOnce();
  });

  test("that was refused after it had been replaced costs no renewal", async () => {
    const renew = renewing({ outcome: "renewed", tokens: tokensOf("2") });
    const tokens = sessionTokens(tokensOf("1"), renew);
    await tokens.accessToken(REQUEST_ID, "access-1");

    expect(await tokens.accessToken(REQUEST_ID, "access-1")).toBe("access-2");
    expect(renew).toHaveBeenCalledOnce();
  });
});

describe("the end", () => {
  test("is that of the refresh token, to the millisecond", async () => {
    const renew = renewing();
    const tokens = sessionTokens(tokensOf("1"), renew);

    now = START + 30 * MINUTE - 1;
    expect(tokens.over).toBeNull();
    now += 1;
    expect(tokens.over).toBe("expired");
    expect(await tokens.accessToken(REQUEST_ID)).toBeNull();
    expect(renew).not.toHaveBeenCalled();
  });

  test("moves with a renewal", async () => {
    now = START + 10 * MINUTE;
    const renewed = tokensOf("2");
    now = START;
    const tokens = sessionTokens(
      tokensOf("1"),
      renewing({ outcome: "renewed", tokens: renewed }),
    );
    now = START + 10 * MINUTE;
    await tokens.accessToken(REQUEST_ID);

    now = START + 40 * MINUTE - 1;
    expect(tokens.over).toBeNull();
    now += 1;
    expect(tokens.over).toBe("expired");
  });

  test("is that of the access token without a refresh token", async () => {
    const renew = renewing();
    const tokens = sessionTokens(tokensOf("1", { refresh: null }), renew);

    now = START + 5 * MINUTE - 1;
    expect(tokens.over).toBeNull();
    expect(await tokens.accessToken(REQUEST_ID)).toBe("access-1");
    now += 1;
    expect(tokens.over).toBe("expired");
    expect(await tokens.accessToken(REQUEST_ID)).toBeNull();
    expect(renew).not.toHaveBeenCalled();
  });

  test("doesn't come while a renewal is under way: the answer decides", async () => {
    const answer = Promise.withResolvers<Renewal>();
    const tokens = sessionTokens(tokensOf("1"), () => answer.promise);
    now = START + 30 * MINUTE - 1;
    const waiting = tokens.accessToken(REQUEST_ID);

    now += MINUTE;
    expect(tokens.over).toBeNull();
    answer.resolve({ outcome: "renewed", tokens: tokensOf("2") });

    expect(await waiting).toBe("access-2");
    expect(tokens.over).toBeNull();
  });

  test("comes when Keycloak refuses, though the access token has time left", async () => {
    const renew = renewing({ outcome: "refused" });
    const tokens = sessionTokens(tokensOf("1", { access: 30 * SECOND }), renew);

    expect(await tokens.accessToken(REQUEST_ID)).toBeNull();
    expect(tokens.over).toBe("refused");
    expect(await tokens.accessToken(REQUEST_ID)).toBeNull();
    expect(renew).toHaveBeenCalledOnce();
    // The line of the session's end says it.
    expect(lines()).toEqual([]);
  });
});

describe("while Keycloak can't be reached", () => {
  test("the token works on, and the next attempt comes after five seconds", async () => {
    const renew = renewing(
      { outcome: "unreachable" },
      { outcome: "renewed", tokens: tokensOf("2") },
    );
    const tokens = sessionTokens(tokensOf("1", { access: 30 * SECOND }), renew);

    expect(await tokens.accessToken(REQUEST_ID)).toBe("access-1");
    now += 5 * SECOND - 1;
    expect(await tokens.accessToken(REQUEST_ID)).toBe("access-1");
    expect(renew).toHaveBeenCalledOnce();

    now += 1;
    expect(await tokens.accessToken(REQUEST_ID)).toBe("access-2");
    expect(renew.mock.calls.map(([refresh]) => refresh)).toEqual([
      "refresh-1",
      "refresh-1",
    ]);
    expect(lines()).toMatchObject([{ why: "unreachable" }, { why: null }]);
  });

  test("the five seconds begin when the attempt has failed", async () => {
    const answer = Promise.withResolvers<Renewal>();
    const renew = renewing({ outcome: "unreachable" });
    renew.mockReturnValueOnce(answer.promise);
    const tokens = sessionTokens(tokensOf("1", { access: 50 * SECOND }), renew);
    const waiting = tokens.accessToken(REQUEST_ID);
    now += 5 * SECOND;
    answer.resolve({ outcome: "unreachable" });
    await waiting;

    now += 5 * SECOND - 1;
    await tokens.accessToken(REQUEST_ID);
    expect(renew).toHaveBeenCalledOnce();
  });

  test("there is no token once the held one is over, and the session stays", async () => {
    const renew = renewing({ outcome: "unreachable" });
    const tokens = sessionTokens(tokensOf("1"), renew);
    now = START + 5 * MINUTE;

    // For the one that starts it, for the one that waits, and for the next.
    const both = [1, 2].map(() => tokens.accessToken(REQUEST_ID));
    for (const waiting of both)
      await expect(waiting).rejects.toBeInstanceOf(NoTokenNow);
    await expect(tokens.accessToken(REQUEST_ID)).rejects.toBeInstanceOf(
      NoTokenNow,
    );
    expect(renew).toHaveBeenCalledOnce();
    expect(tokens.over).toBeNull();
  });

  test("there is none for a request whose token the API has refused, and others keep theirs", async () => {
    const tokens = sessionTokens(
      tokensOf("1"),
      renewing({ outcome: "unreachable" }),
    );

    await expect(
      tokens.accessToken(REQUEST_ID, "access-1"),
    ).rejects.toBeInstanceOf(NoTokenNow);
    expect(await tokens.accessToken(REQUEST_ID)).toBe("access-1");
  });
});

describe.each(["lost", "rejected"] as const)("after %s", (outcome) => {
  test("the refresh token is given up, and the access token works until its end", async () => {
    const renew = renewing({ outcome });
    const tokens = sessionTokens(tokensOf("1", { access: 30 * SECOND }), renew);

    expect(await tokens.accessToken(REQUEST_ID)).toBe("access-1");
    now += 30 * SECOND - 1;
    expect(await tokens.accessToken(REQUEST_ID)).toBe("access-1");
    expect(tokens.over).toBeNull();
    now += 1;
    expect(await tokens.accessToken(REQUEST_ID)).toBeNull();
    expect(tokens.over).toBe("expired");

    expect(renew).toHaveBeenCalledOnce();
    expect(lines()).toMatchObject([{ why: outcome }]);
  });

  test("a token that the API has refused isn't given again", async () => {
    const renew = renewing({ outcome });
    const tokens = sessionTokens(tokensOf("1"), renew);

    expect(await tokens.accessToken(REQUEST_ID, "access-1")).toBeNull();
    expect(await tokens.accessToken(REQUEST_ID, "access-1")).toBeNull();
    expect(renew).toHaveBeenCalledOnce();
  });
});

test("a mistake that a renewal reports has the ID of the request that started it", async () => {
  const tokens = sessionTokens(
    tokensOf("1", { access: 30 * SECOND }),
    (_, report) => {
      report(new TypeError("Only for whoever reads the log"));
      return Promise.resolve({ outcome: "rejected" });
    },
  );
  await tokens.accessToken(REQUEST_ID);

  expect(lines()).toMatchObject([
    { event: "error.unhandled", request_id: REQUEST_ID, error: "TypeError" },
    { event: "session.renewed", request_id: REQUEST_ID, why: "rejected" },
  ]);
});

describe("giving up the tokens", () => {
  test("gives the refresh token to revoke, and no access token from then on", async () => {
    const renew = renewing();
    const tokens = sessionTokens(tokensOf("1"), renew);

    expect(await tokens.giveUp()).toBe("refresh-1");
    expect(await tokens.accessToken(REQUEST_ID)).toBeNull();
    expect(renew).not.toHaveBeenCalled();
  });

  test("waits for a renewal, whose new token is the one to revoke", async () => {
    const answer = Promise.withResolvers<Renewal>();
    const tokens = sessionTokens(
      tokensOf("1", { access: 30 * SECOND }),
      () => answer.promise,
    );
    const waiting = tokens.accessToken(REQUEST_ID);
    const left = tokens.giveUp();
    answer.resolve({ outcome: "renewed", tokens: tokensOf("2") });

    expect(await left).toBe("refresh-2");
    expect(await waiting).toBeNull();
  });

  test("has none left after a renewal whose answer was lost", async () => {
    const tokens = sessionTokens(
      tokensOf("1", { access: 30 * SECOND }),
      renewing({ outcome: "lost" }),
    );
    void tokens.accessToken(REQUEST_ID);

    expect(await tokens.giveUp()).toBeUndefined();
  });
});

describe("the sweep", () => {
  test("removes every minute what is over, and leaves the others", () => {
    vi.useFakeTimers({ now: START });
    const sessions = new Sessions();
    const add = (lives: { access?: number; refresh?: number | null }) => {
      const tokens = new SessionTokens(
        tokensOf("1", lives),
        renewing(),
        Date.now,
      );
      const session = new Session("Person A", tokens);
      sessions.add(session, REQUEST_ID);
      return session;
    };
    const short = add({ refresh: MINUTE });
    const long = add({ refresh: MINUTE + 1 });
    expect(lines()).toMatchObject(
      Array(2).fill({ event: "session.started", request_id: REQUEST_ID }),
    );
    output = "";

    vi.advanceTimersByTime(MINUTE - 1);
    expect(lines()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(lines()).toEqual([
      {
        time: expect.any(String) as string,
        level: "info",
        event: "session.ended",
        why: "expired",
      },
    ]);
    // It is gone, and not only over.
    expect(sessions.end(short.id, "signed_out", REQUEST_ID)).toBeUndefined();
    expect(sessions.find(long.id, REQUEST_ID)).toBe(long);

    vi.advanceTimersByTime(MINUTE);
    expect(lines()).toHaveLength(2);
    expect(sessions.end(long.id, "signed_out", REQUEST_ID)).toBeUndefined();
  });
});
