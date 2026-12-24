import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  // Only in the specimen's build, which react-router.config.ts keeps apart from the one that ships.
  ...(process.env.SPECIMEN === "1"
    ? [route("specimen", "routes/specimen.tsx")]
    : []),
] satisfies RouteConfig;
