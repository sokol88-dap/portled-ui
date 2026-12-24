# Operations

How to start, stop and upgrade portled-ui on one PC with Docker, and how to read its logs. What each variable means is in [Configuration](architecture.md#configuration).

`deploy/docker/compose.yaml` is the Compose project `portled-ui` with one service, `ui`. It has no volume, so removing its container loses nothing that is saved. Run every command below from the root of the repository: `.env` there tells Compose where the file is.

## Starting

portled-api's stack comes first, because it makes the [shared network](#the-shared-network), and its Keycloak signs people in. Once, copy the settings, and write [the client's secret](#the-clients-secret) into them:

```bash
cp .env.example .env && chmod 600 .env
```

Then:

```bash
docker compose up --build --detach --wait
curl -fsS http://127.0.0.1:3000/health/ready
```

`--wait` returns once the container is healthy, and fails if it isn't. The last command answers `{"status":"ready"}`. The interface is at `http://127.0.0.1:3000`, on this PC only.

- **The address in the browser has to be `PORTLED_UI_PUBLIC_URL`**, character by character. With the default, `http://localhost:3000` gets `400`.
- **"container portled-ui-ui-1 is unhealthy"**: read [the logs](#logs). A wrong value in `.env` is named there, and Docker starts the container again and again until it is corrected.
- **`PORTLED_UI_PUBLIC_URL` has to be the same in portled-api's `.env`.** Keycloak sends a browser back to the addresses that it has registered, and to no other.
- After a restart of the PC, Docker starts the container again, unless it was stopped by hand.

## The client's secret

portled-ui signs people in as the client `portled-ui` of Keycloak. Keycloak made the client's secret, and nobody else knows it.

1. Read it as portled-api's [operations.md](https://github.com/sokol88-dap/portled-api/blob/main/docs/operations.md#the-web-interfaces-client) says.
2. Write it into `.env` with an editor, as `PORTLED_UI_OIDC__CLIENT_SECRET`. Never put it on a command line, which the shell keeps. Git ignores `.env`.
3. `docker compose up --detach --wait` gives it to the container.

| What you see | What it means | What to do |
|---|---|---|
| The container is unhealthy, and its log says `PORTLED_UI_OIDC__CLIENT_SECRET has to be …` | It is missing. | The steps above |
| After Keycloak's page "Signing in isn't possible now", each time, and the log has an `error.unhandled` with `ResponseBodyError` | It is wrong, or was [rotated](https://github.com/sokol88-dap/portled-api/blob/main/docs/operations.md#rotating-the-web-interfaces-secret). | The steps above |
| Open sessions end within five minutes, and the log has `session.renewed` with `"why":"rejected"` beside an `error.unhandled` | The same, while the server was running: Keycloak refuses to renew a token with that secret. | The steps above |
| Keycloak's own page says that the client wasn't found | The realm is older than the client. Keycloak never imports a realm again that it has. | [Add the client once](https://github.com/sokol88-dap/portled-api/blob/main/docs/operations.md#upgrading-to-the-web-interfaces-client), and then the steps above |
| Keycloak's own page says that `redirect_uri` is invalid | It has another address of portled-ui registered. | Correct both addresses of the client in Keycloak |
| "The ledger doesn't accept this sign-in" | portled-api refuses Keycloak's token: another issuer or audience. | Compare its `PORTLED_OIDC__*` with this `PORTLED_UI_OIDC__ISSUER` |
| "Signing in isn't possible now" before Keycloak's page | Without an `error.unhandled` in the log, Keycloak doesn't answer. With one, it is there and answers something else, such as another issuer. | Start it, or compare `PORTLED_UI_OIDC__ISSUER` and `PORTLED_UI_OIDC__BACKCHANNEL_URL` with portled-api's `KEYCLOAK_PUBLIC_URL` |

## Stopping

```bash
docker compose stop    # keeps the container
docker compose down    # removes it
```

The server takes no new request and lets those that have begun finish, for ten seconds at most. Docker waits for 15.

## Upgrading

```bash
git pull
docker compose up --build --detach --wait
```

Compare `.env` with `.env.example` first: a version may bring a variable. The running container is replaced only after the new image is built. To go back, check out the earlier commit and run the second command again.

## Logs

```bash
docker compose logs --follow ui
docker compose logs --no-log-prefix ui | grep -v '"path":"/health/ready"'
```

Each line is one JSON object ([events and fields](architecture.md#logs)). The health check asks every ten seconds, and each time is a line, which the second command leaves out. Why the server didn't start is plain text.

**If the interface can't reach portled-api**, `"event":"api.request"` finds each request to it, with its `failure`. `no_connection` means that portled-api's stack is down or that `PORTLED_UI_API_URL` is wrong. Readiness doesn't depend on portled-api, so the container is healthy all the same.

What the last health checks said isn't in the logs:

```bash
docker inspect --format '{{json .State.Health}}' "$(docker compose ps --all --quiet ui)"
```

## The demo portfolio

`scripts/load-demo.ts` records the made-up portfolio of the [approved screens](mockups/screens.html), to have something to look at: two accounts at Bank A, shares at Broker C and Broker D, a pension, a wallet, and an account in Canada for whose currency there is no rate. It needs Node.js and the packages of `npm ci`, and both stacks running.

1. [Invite a person](https://github.com/sokol88-dap/portled-api/blob/main/docs/operations.md#inviting-a-person) for it, and not yourself: **nothing deletes afterwards what is recorded**.
2. Start the script. It prints an address.

   ```bash
   node scripts/load-demo.ts
   ```

3. Open the address in a private window, sign in as that person, and choose **Yes** to grant the access.
4. Once the script says that the portfolio is loaded, sign in to the interface as that person, and choose 31 October 2026.

- **Signing out asks a question if you opened the address in the same browser window as the interface.** The script signs in as Keycloak's client `portled-cli`, which then shares the session of that browser with portled-ui. So Keycloak asks "Do you want to log out?" when you sign out. **Logout** ends it. If you leave the page, you are signed out of the interface all the same, but Keycloak still knows you, and the next sign-in asks for no password. A private window for the address avoids it.
- **It refuses a person who has accounts**, so it never mixes with real entries and never loads twice.
- **If it stops halfway**, it says so. What was recorded by then stays, so invite another person.
- **A stack at other addresses** is named by `PORTLED_UI_API_URL` and `PORTLED_UI_OIDC__ISSUER`, as this PC reaches them. Without them it is `http://127.0.0.1:8000` and `http://localhost:8080/realms/portled`. The script doesn't read `.env`, whose addresses are those of the container.
- It keeps the token in memory and never prints it.

## The shared network

portled-ui reaches portled-api and Keycloak on the Docker network `portled-link`. portled-api's Compose project makes it. Here it is `external`, so Compose never makes or removes it.

| Message | What it means | What to do |
|---|---|---|
| `network portled-link declared as external, but could not be found` | portled-api's stack was never started on this PC, or was taken down. | Start it. To run the interface without it, make the network: `docker network create portled-link`. |
| `failed to set up container networking: network <ID> not found` | The network was removed and made again while this container was stopped. The container still names the old one. | `docker compose down`, then start as above. |

- **A network made by hand doesn't stand in the way of portled-api.** Its `docker compose up` warns that the network `exists but was not created by compose`, uses it, and gives its containers their names there. Its `docker compose down` then leaves the network alone. Tried with Compose 5.6.0 on 2026-12-24.
- **To let portled-api make it after all**, take both projects down, run `docker network rm portled-link`, and start portled-api first.
- **portled-api can be taken down while this container runs.** Docker keeps the network because it is in use, and portled-api finds it again at its next start.

## The image

`deploy/docker/Dockerfile` installs, builds, and copies the build, the production dependencies, `server.ts` and the health check into the official Node.js image. The container runs as user 10001, with a read-only filesystem, without capabilities, and can't gain privileges.

The job `image` in CI builds it once, starts the whole system with it, and checks the user, the filesystem and the [first path](testing.md#end-to-end) of a person. It fails on a critical vulnerability that has a fix. The job's summary names the commit and the image ID.

| Pinned by digest | Where |
|---|---|
| Node.js | `deploy/docker/Dockerfile`, twice. The version is that of `.node-version`, so both change together. |
| actionlint, hadolint | `scripts/checks` |
| Trivy | `.github/workflows/ci.yml` |

`docker buildx imagetools inspect <image>:<version>` prints the digest of a new version. Take the one of the index, which covers every platform.
