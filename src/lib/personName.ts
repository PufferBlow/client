import { shownName } from "./deletedAccount";

/**
 * Someone from another server is kept here under a name like `fedi_ada_1a2b3c4d5e`, so two people called ada can
 * both be known. People see the name that person goes by on their own server.
 */
const KEPT_AS = /^fedi_(.+)_[0-9a-f]{10}$/;

const isElsewhere = (host: string | null | undefined, home: string | undefined) => !!host && !!home && host !== home;

/** The name this server keeps for someone from elsewhere, which only works here (never as `name@host`). */
export const isKeptName = (username: string): boolean => KEPT_AS.test(username);

/**
 * What to call someone. The name is only taken apart for people from another server, so nobody here can pass for
 * someone else by signing up with a name of that shape.
 */
export function personName(person: { username: string; host?: string | null }, home: string | undefined): string {
  const kept = isElsewhere(person.host, home) ? KEPT_AS.exec(person.username)?.[1] : undefined;
  return kept ?? shownName(person.username);
}

/** Their whole address: `name@host`. */
export const personAddress = (person: { username: string; host?: string | null }, home: string | undefined): string => {
  const host = person.host || home;
  return host ? `${personName(person, home)}@${host}` : personName(person, home);
};

/**
 * What to write to mention or look for someone: their username, or `name@host` for someone from another server
 * (`@ada@reef.example`), since a plain `@ada` is whoever is called that here.
 */
export function personHandle(person: { username: string; host?: string | null }, home: string | undefined): string {
  const kept = isElsewhere(person.host, home) ? KEPT_AS.exec(person.username)?.[1] : undefined;
  return kept ? `${kept}@${person.host}` : person.username;
}

/** Every way others here can mention the signed-in person, lowercase. They may be from another server themselves. */
export function ownHandles(me: { username: string; origin_server?: string | null }): ReadonlySet<string> {
  const kept = me.origin_server ? KEPT_AS.exec(me.username)?.[1] : undefined;
  return new Set([me.username.toLowerCase(), ...(kept ? [`${kept}@${me.origin_server}`.toLowerCase()] : [])]);
}

/** Where someone is from, said only when it is not here. */
export const elsewhere = (host: string | null | undefined, home: string | undefined): string | null => (isElsewhere(host, home) ? `@${host}` : null);
