# Operations

How to start, stop and upgrade portled-ui on one PC with Docker, and how to read its logs. What each variable means is in [Configuration](architecture.md#configuration).

`deploy/docker/compose.yaml` is the Compose project `portled-ui` with one service, `ui`. It has no volume, so removing its container loses nothing that is saved. Run every command below from the root of the repository: `.env` there tells Compose where the file is.

## Starting

portled-api's stack comes first, because it makes the [shared network](#the-shared-network). Then:

```bash
cp .env.example .env                      # once
docker compose up --build --detach --wait
curl -fsS http://127.0.0.1:3000/health/ready
```

`--wait` returns once the container is healthy, and fails if it isn't. The last command answers `{"status":"ready"}`. The interface is at `http://127.0.0.1:3000`, on this PC only.

- **The address in the browser has to be `PORTLED_UI_PUBLIC_URL`**, character by character. With the default, `http://localhost:3000` gets `400`.
- **"container portled-ui-ui-1 is unhealthy"**: read [the logs](#logs). A wrong value in `.env` is named there, and Docker starts the container again and again until it is corrected.
- After a restart of the PC, Docker starts the container again, unless it was stopped by hand.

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

The job `image` in CI builds it once, starts Compose with it, and checks the user and the filesystem. It fails on a critical vulnerability that has a fix. The job's summary names the commit and the image ID.

| Pinned by digest | Where |
|---|---|
| Node.js | `deploy/docker/Dockerfile`, twice. The version is that of `.node-version`, so both change together. |
| actionlint, hadolint | `scripts/checks` |
| Trivy | `.github/workflows/ci.yml` |

`docker buildx imagetools inspect <image>:<version>` prints the digest of a new version. Take the one of the index, which covers every platform.
