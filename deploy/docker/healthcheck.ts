// The container's health check. Docker runs it in the server's container, with the server's environment, and reads the
// exit code. What it prints is in `docker inspect`.

import { get } from "node:http";

/** The defaults and the empty value are those of app/.server/config.ts, which the image holds only inside the build. */
function given(name: string, fallback: string): string {
  const value = process.env[name];
  return value === undefined || value === "" ? fallback : value;
}

const publicUrl = given("PORTLED_UI_PUBLIC_URL", "http://127.0.0.1:3000");

get(
  {
    host: "127.0.0.1",
    port: given("PORTLED_UI_LISTEN__PORT", "3000"),
    path: "/health/ready",
    // The gate refuses any other, and the published port may be another one than the server's. Not parsed, because the
    // error of `new URL` quotes the value.
    headers: { Host: publicUrl.replace("http://", "") },
    agent: false,
  },
  (response) => {
    response.resume();
    // Not caught, like a refused connection, so Node.js prints it and exits with 1.
    if (response.statusCode !== 200)
      throw new Error(`/health/ready answered ${response.statusCode ?? 0}`);
  },
);
