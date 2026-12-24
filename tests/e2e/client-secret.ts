// Prints the secret of the client portled-ui for scripts/e2e, which writes it into a file that only the user can read.

import { clientSecret } from "./keycloak.ts";

process.stdout.write(await clientSecret());
