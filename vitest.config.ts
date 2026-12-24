import { defineConfig } from "vitest/config";

declare module "vitest" {
  interface ProvidedContext {
    /** What the clock has to say at the moment that business-date.test.ts looks at, if the run is in a zone of ours. */
    zone: { name: string; localDay: number; offset: number } | undefined;
  }
}

/** UTC itself, which a moment names, one zone where a day begins long before it does there, and one long after. */
const ZONES = [
  { name: "UTC", localDay: 31, offset: 0 },
  { name: "Pacific/Kiritimati", localDay: 1, offset: -14 * 60 },
  { name: "America/Los_Angeles", localDay: 31, offset: 7 * 60 },
];

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
          provide: { zone: undefined },
        },
      },
      // No time zone touches a business date.
      ...ZONES.map((zone) => ({
        test: {
          name: `unit ${zone.name}`,
          include: ["tests/unit/business-date.test.ts"],
          env: { TZ: zone.name },
          provide: { zone },
        },
      })),
      { test: { name: "server", include: ["tests/server/**/*.test.ts"] } },
    ],
  },
});
