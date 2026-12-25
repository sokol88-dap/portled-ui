import { describe, expect, test } from "vitest";

import { keptForADay } from "../../app/.server/api/reference";
import { ApiUnreachable, SessionEnded } from "../../app/.server/api/results";

const DAY = 24 * 60 * 60 * 1000;

/** A list that is kept, with a clock that the test moves and a source whose answers it gives. */
function kept() {
  let time = 1_000_000;
  const asked: { by: string; answer: PromiseWithResolvers<string> }[] = [];
  const list = keptForADay<string>(() => time);
  return {
    /** Who asked the source, in their order. */
    askers: () => asked.map(({ by }) => by),
    /** One person's question. */
    question: (by = "a person") =>
      list(() => {
        const answer = Promise.withResolvers<string>();
        asked.push({ by, answer });
        return answer.promise;
      }),
    answers: (list: string) => asked.at(-1)?.answer.resolve(list),
    fails: (error: Error) => asked.at(-1)?.answer.reject(error),
    pass: (milliseconds: number) => {
      time += milliseconds;
    },
  };
}

/** What became of a question, without failing for one that nobody has looked at yet. */
const outcomeOf = (question: Promise<string>) =>
  question.catch((error: unknown) => error);

/** Lets everything run that waits for nothing but its turn. */
const settle = () =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

test("ten questions at once ask once", async () => {
  const { question, answers, askers } = kept();
  const questions = Array.from({ length: 10 }, () => question());
  answers("the list");
  expect(await Promise.all(questions)).toEqual(
    Array.from({ length: 10 }, () => "the list"),
  );
  expect(askers()).toHaveLength(1);
  expect(await question()).toBe("the list");
  expect(askers()).toHaveLength(1);
});

test("a day after the question it is asked again, and not a moment before", async () => {
  const { question, answers, askers, pass } = kept();
  const first = question();
  // The API counts the day from its answer, which can't be older than the question.
  pass(5_000);
  answers("the first list");
  await first;

  pass(DAY - 5_001);
  expect(await question()).toBe("the first list");
  expect(askers()).toHaveLength(1);

  pass(1);
  const second = question();
  expect(askers()).toHaveLength(2);
  answers("the second list");
  expect(await second).toBe("the second list");
  expect(await question()).toBe("the second list");
});

describe("a question that fails", () => {
  test("isn't kept", async () => {
    const { question, answers, fails, askers } = kept();
    const first = outcomeOf(question());
    fails(new ApiUnreachable());
    expect(await first).toBeInstanceOf(ApiUnreachable);

    const second = question();
    answers("the list");
    expect(await second).toBe("the list");
    expect(askers()).toHaveLength(2);
  });

  test("fails for all who wait if the ledger can't be reached, and nobody asks again", async () => {
    const { question, fails, askers } = kept();
    const questions = ["one", "two", "three"].map((by) =>
      outcomeOf(question(by)),
    );
    fails(new ApiUnreachable());
    for (const outcome of await Promise.all(questions))
      expect(outcome).toBeInstanceOf(ApiUnreachable);
    expect(askers()).toEqual(["one"]);
  });

  test("fails for its asker alone if it is about their session, and the next asks for the rest", async () => {
    const { question, answers, fails, askers } = kept();
    const [one, two, three, four] = ["one", "two", "three", "four"].map((by) =>
      outcomeOf(question(by)),
    );
    const ended = new SessionEnded();
    fails(ended);
    expect(await one).toBe(ended);
    await settle();
    // One at a time again.
    expect(askers()).toEqual(["one", "two"]);

    const refused = new Error("refused");
    fails(refused);
    expect(await two).toBe(refused);
    await settle();
    expect(askers()).toEqual(["one", "two", "three"]);

    answers("the list");
    expect(await Promise.all([three, four])).toEqual(["the list", "the list"]);
    expect(askers()).toHaveLength(3);
  });
});
