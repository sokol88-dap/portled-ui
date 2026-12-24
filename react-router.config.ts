import type { Config } from "@react-router/dev/config";

export default {
  ssr: true,
  // The other mode asks for routes at a path that React Router lets browsers cache for a year. The routes are few.
  routeDiscovery: { mode: "initial" },
} satisfies Config;
