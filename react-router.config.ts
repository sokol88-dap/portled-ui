import type { Config } from "@react-router/dev/config";

export default {
  ssr: true,
  // app/routes.ts has the specimen only in this build, which never ships.
  buildDirectory: process.env.SPECIMEN === "1" ? "build-specimen" : "build",
  // The other mode asks for routes at a path that React Router lets browsers cache for a year. The routes are few.
  routeDiscovery: { mode: "initial" },
} satisfies Config;
