// People, and a browser without JavaScript for the server layer: it keeps cookies and follows redirects between
// portled-ui and Keycloak, one at a time.

import { randomUUID } from "node:crypto";
import type { Agent } from "node:http";

import { holds, nothing } from "./portfolio";
import { type Answer, ask, type Server } from "./server";
import type { StandInApi } from "./stand-in-api";
import type { KeycloakPerson } from "./stand-in-keycloak";

export interface Person extends KeycloakPerson {
  /** The ID in portled-api. */
  id: string;
}

/**
 * Somebody new, whom portled-api knows and who has nothing recorded yet. A name of their own, unless the test gives one,
 * or `null` for none.
 */
export function newPerson(api: StandInApi, name?: string | null): Person {
  const id = randomUUID();
  const mark = id.slice(0, 8);
  const person = {
    id,
    subject: `subject-${mark}`,
    name: name === undefined ? `Person ${mark}` : name,
    email: `person-${mark}@mail.example`,
  };
  knows(api, person);
  holds(api, person, nothing());
  return person;
}

/** portled-api answers who the person is, also after it has refused to. */
export function knows(api: StandInApi, { id, subject }: Person): void {
  api.for(subject).answers("GET /auth/me", {
    id,
    issuer: "http://localhost:8080/realms/portled",
    subject,
  });
}

/** An answer, and the address that gave it. */
export interface Visit extends Answer {
  address: string;
}

interface Asking {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

interface StoredCookie {
  value: string;
  path: string;
}

export class Visitor {
  /** Everything that this browser got, in its order. */
  readonly visits: Visit[] = [];
  readonly #publicUrl: string;
  readonly #agent: Agent | undefined;
  // A browser keeps a cookie for a host, whatever the port is.
  readonly #cookies = new Map<string, Map<string, StoredCookie>>();

  /** With an agent it keeps its connections, as a browser does. A test that asks hundreds of times gives one. */
  constructor({ publicUrl }: Pick<Server, "publicUrl">, agent?: Agent) {
    this.#publicUrl = publicUrl;
    this.#agent = agent;
  }

  /** One request, with the cookies that belong to it. A path is one of portled-ui. */
  async open(
    address: string,
    { method = "GET", headers = {}, body }: Asking = {},
  ): Promise<Visit> {
    const url = new URL(address, this.#publicUrl);
    const cookies = [...(this.#cookies.get(url.hostname) ?? [])]
      .filter(([, { path }]) => url.pathname.startsWith(path))
      .map(([name, { value }]) => `${name}=${value}`);
    const answer = await ask(
      { port: Number(url.port), publicUrl: url.origin },
      {
        method,
        path: `${url.pathname}${url.search}`,
        headers: {
          ...(cookies.length > 0 && { Cookie: cookies.join("; ") }),
          ...(method !== "GET" && { Origin: this.#publicUrl }),
          ...headers,
        },
        ...(body !== undefined && { body }),
        ...(this.#agent && { agent: this.#agent }),
      },
    );
    for (const cookie of answer.headers["set-cookie"] ?? [])
      this.#keep(url.hostname, cookie);
    const visit = { ...answer, address: url.href };
    this.visits.push(visit);
    return visit;
  }

  /** Goes where the answer leads, one step. */
  follow({ address, headers }: Visit): Promise<Visit> {
    if (headers.location === undefined)
      throw new Error(`${address} leads nowhere`);
    return this.open(new URL(headers.location, address).href);
  }

  /** Opens an address and follows every redirect, as a browser does. */
  async go(address: string, asking?: Asking): Promise<Visit> {
    let visit = await this.open(address, asking);
    for (let step = 0; visit.headers.location !== undefined; step++) {
      if (step === 10) throw new Error(`${address} goes round`);
      visit = await this.follow(visit);
    }
    return visit;
  }

  /** The whole way through Keycloak, for the person whom the stand-in signs in. It ends at the path. */
  async signIn(path = "/"): Promise<Visit> {
    const visit = await this.go(path);
    if (visit.address !== new URL(path, this.#publicUrl).href)
      throw new Error(`Signing in ended at ${visit.address}, ${visit.status}`);
    return visit;
  }

  /** What it would send to portled-ui, as "<name>=<value>". */
  cookie(name: string): string | undefined {
    const { hostname } = new URL(this.#publicUrl);
    const cookie = this.#cookies.get(hostname)?.get(name);
    return cookie && `${name}=${cookie.value}`;
  }

  #keep(host: string, header: string): void {
    const [pair = "", ...attributes] = header.split("; ");
    const [name = "", ...value] = pair.split("=");
    const attribute = (wanted: string) =>
      attributes
        .map((it) => it.split("="))
        .find(([key = ""]) => key.toLowerCase() === wanted)?.[1];
    const cookies = this.#cookies.get(host) ?? new Map<string, StoredCookie>();
    this.#cookies.set(host, cookies);
    if (attribute("max-age") === "0") cookies.delete(name);
    else
      cookies.set(name, {
        value: value.join("="),
        path: attribute("path") ?? "/",
      });
  }
}
