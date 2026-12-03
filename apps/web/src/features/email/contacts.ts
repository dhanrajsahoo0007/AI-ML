import { z } from "zod";
import { EmailSendError } from "./sender";

// The contact-list half of the email port (T-041): Resend contacts and segments, which newsletter Broadcasts are
// sent to. The newsletter's list sync (features/newsletter/list-sync.ts) keeps them equal to the confirmed
// subscribers in Postgres. Endpoints, checked against Resend's API reference on 2026-12-03:
//
//   PATCH  /contacts/{id|email}                 { unsubscribed }            → { object, id }
//   POST   /contacts                            { email, unsubscribed, segments: [{ id }] } → { object, id }
//   DELETE /contacts/{id|email}                                             → { object, contact, deleted }
//   GET    /contacts/{id}/segments?limit=100    → { object: "list", data: [{ id, name, created_at }], has_more }
//   POST   /contacts/{id|email}/segments/{segmentId}
//   DELETE /contacts/{id|email}/segments/{segmentId}
//   GET    /contacts?segment_id=…&limit=100&after=<contact id> → { data: [{ id, email, unsubscribed, … }], has_more }
//
// `unsubscribed` is the contact's global status: true stops every Broadcast. Errors are EmailSendError (429 and 5xx
// retryable) carrying the method and status only, never the path (it can hold an address) or Resend's message.

export interface Contact {
  id: string;
  email: string;
  unsubscribed: boolean;
}

export interface ContactsPort {
  /** Updates the contact (by id, else by email) or creates it; returns its id. */
  upsert(input: { email: string; contactId?: string | null; unsubscribed: boolean }): Promise<string>;
  /** Marks the contact unsubscribed from all Broadcasts; false when no such contact exists. */
  unsubscribe(ref: string): Promise<boolean>;
  /** Deletes the contact (erasure); false when it didn't exist. */
  remove(ref: string): Promise<boolean>;
  /** The ids of the segments the contact is in. */
  segmentsOf(contactId: string): Promise<string[]>;
  addToSegment(contactId: string, segmentId: string): Promise<void>;
  removeFromSegment(contactId: string, segmentId: string): Promise<void>;
  /** Every contact in a segment (all pages). */
  listSegment(segmentId: string): Promise<Contact[]>;
}

const RESEND_API = "https://api.resend.com";
const PAGE = 100;
const TIMEOUT_MS = 8_000;

const idSchema = z.looseObject({ id: z.string().min(1) });
const errorSchema = z.object({ name: z.string().optional() }).catch({});
const segmentsSchema = z.looseObject({
  data: z.array(z.looseObject({ id: z.string() })),
  has_more: z.boolean().optional(),
});
const contactsSchema = z.looseObject({
  data: z.array(z.looseObject({ id: z.string(), email: z.string(), unsubscribed: z.boolean().optional() })),
  has_more: z.boolean().optional(),
});

class NotFound extends Error {}

export class ResendContacts implements ContactsPort {
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  private async call<T>(method: string, path: string, schema: z.ZodType<T> | null, body?: unknown): Promise<T> {
    // Called unbound: on Workers, fetch invoked as a method of another object throws "Illegal invocation".
    const fetchImpl = this.fetchImpl;
    let res: Response;
    try {
      res = await fetchImpl(`${RESEND_API}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      throw new EmailSendError(`Resend ${method} contacts failed (network)`, { retryable: true, cause: e });
    }
    if (res.status === 404) throw new NotFound();
    if (!res.ok) {
      const { name } = errorSchema.parse(await res.json().catch(() => ({})));
      throw new EmailSendError(`Resend ${method} contacts responded ${res.status}${name ? ` (${name})` : ""}`, {
        retryable: res.status === 429 || res.status >= 500 || res.status === 409,
        status: res.status,
      });
    }
    const text = await res.text();
    return (schema ? schema.parse(text ? JSON.parse(text) : {}) : undefined) as T;
  }

  private async optional(fn: () => Promise<unknown>): Promise<boolean> {
    try {
      await fn();
      return true;
    } catch (e) {
      if (e instanceof NotFound) return false;
      throw e;
    }
  }

  async upsert(input: { email: string; contactId?: string | null; unsubscribed: boolean }): Promise<string> {
    const ref = encodeURIComponent(input.contactId ?? input.email);
    try {
      return (await this.call("PATCH", `/contacts/${ref}`, idSchema, { unsubscribed: input.unsubscribed })).id;
    } catch (e) {
      if (!(e instanceof NotFound)) throw e;
    }
    // A stored id whose contact was deleted at Resend: create it again.
    return (await this.call("POST", "/contacts", idSchema, { email: input.email, unsubscribed: input.unsubscribed }))
      .id;
  }

  unsubscribe(ref: string) {
    return this.optional(() =>
      this.call("PATCH", `/contacts/${encodeURIComponent(ref)}`, null, { unsubscribed: true })
    );
  }

  remove(ref: string) {
    return this.optional(() => this.call("DELETE", `/contacts/${encodeURIComponent(ref)}`, null));
  }

  async segmentsOf(contactId: string): Promise<string[]> {
    const ids: string[] = [];
    let after: string | undefined;
    for (;;) {
      const page = await this.call(
        "GET",
        `/contacts/${encodeURIComponent(contactId)}/segments?limit=${PAGE}${after ? `&after=${encodeURIComponent(after)}` : ""}`,
        segmentsSchema
      );
      ids.push(...page.data.map((s) => s.id));
      if (!page.has_more || page.data.length === 0) return ids;
      after = page.data[page.data.length - 1]!.id;
    }
  }

  async addToSegment(contactId: string, segmentId: string) {
    await this.call(
      "POST",
      `/contacts/${encodeURIComponent(contactId)}/segments/${encodeURIComponent(segmentId)}`,
      null
    );
  }

  async removeFromSegment(contactId: string, segmentId: string) {
    await this.optional(() =>
      this.call("DELETE", `/contacts/${encodeURIComponent(contactId)}/segments/${encodeURIComponent(segmentId)}`, null)
    );
  }

  async listSegment(segmentId: string): Promise<Contact[]> {
    const out: Contact[] = [];
    let after: string | undefined;
    for (;;) {
      const page = await this.call(
        "GET",
        `/contacts?segment_id=${encodeURIComponent(segmentId)}&limit=${PAGE}${after ? `&after=${encodeURIComponent(after)}` : ""}`,
        contactsSchema
      );
      out.push(
        ...page.data.map((c) => ({ id: c.id, email: c.email.toLowerCase(), unsubscribed: c.unsubscribed ?? false }))
      );
      if (!page.has_more || page.data.length === 0) return out;
      after = page.data[page.data.length - 1]!.id;
    }
  }
}

/** In-memory contacts and segments: the stub for tests and for local runs without Resend. */
export class MemoryContacts implements ContactsPort {
  readonly contacts = new Map<string, Contact & { segments: Set<string> }>();
  /** Every call, as `method:what`, for assertions. */
  readonly calls: string[] = [];
  /** Set to make every call fail (a Resend outage). */
  failing = false;
  private static n = 0;

  private check(call: string) {
    this.calls.push(call);
    if (this.failing) throw new EmailSendError("Resend PATCH contacts responded 503", { retryable: true, status: 503 });
  }

  private find(ref: string) {
    return this.contacts.get(ref) ?? [...this.contacts.values()].find((c) => c.email === ref.toLowerCase());
  }

  async upsert(input: { email: string; contactId?: string | null; unsubscribed: boolean }) {
    this.check("upsert");
    const existing = this.find(input.contactId ?? input.email);
    if (existing) {
      existing.unsubscribed = input.unsubscribed;
      return existing.id;
    }
    const id = `ct_${++MemoryContacts.n}`;
    this.contacts.set(id, {
      id,
      email: input.email.toLowerCase(),
      unsubscribed: input.unsubscribed,
      segments: new Set(),
    });
    return id;
  }

  async unsubscribe(ref: string) {
    this.check("unsubscribe");
    const c = this.find(ref);
    if (c) c.unsubscribed = true;
    return Boolean(c);
  }

  async remove(ref: string) {
    this.check("remove");
    const c = this.find(ref);
    if (c) this.contacts.delete(c.id);
    return Boolean(c);
  }

  async segmentsOf(contactId: string) {
    this.check("segmentsOf");
    return [...(this.find(contactId)?.segments ?? [])];
  }

  async addToSegment(contactId: string, segmentId: string) {
    this.check("addToSegment");
    this.find(contactId)?.segments.add(segmentId);
  }

  async removeFromSegment(contactId: string, segmentId: string) {
    this.check("removeFromSegment");
    this.find(contactId)?.segments.delete(segmentId);
  }

  async listSegment(segmentId: string) {
    this.check("listSegment");
    return [...this.contacts.values()]
      .filter((c) => c.segments.has(segmentId))
      .map(({ id, email, unsubscribed }) => ({ id, email, unsubscribed }));
  }
}

/** Resend's contacts when RESEND_API_KEY is set, else null (nothing to sync with: rows stay queued). */
export function contactsFor(env: { RESEND_API_KEY?: string }): ContactsPort | null {
  return env.RESEND_API_KEY ? new ResendContacts(env.RESEND_API_KEY) : null;
}
