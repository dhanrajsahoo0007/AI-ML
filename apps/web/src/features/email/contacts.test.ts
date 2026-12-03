import { describe, expect, it } from "vitest";
import { ResendContacts } from "./contacts";
import { EmailSendError } from "./sender";

// The Resend contacts adapter against a fake fetch: the request shapes from Resend's API reference
// (checked 2026-12-03) and the error rules (no address or Resend message in errors).

type Call = { method: string; url: string; body?: unknown };

function fakeFetch(handler: (call: Call) => Response) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    const call = { method: init?.method ?? "GET", url, body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    return handler(call);
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

describe("ResendContacts", () => {
  it("updates an existing contact by id, and creates one when Resend has none", async () => {
    const { calls, fetchImpl } = fakeFetch((c) =>
      c.method === "PATCH" ? new Response("{}", { status: 404 }) : Response.json({ object: "contact", id: "ct_new" })
    );
    const port = new ResendContacts("re_test", fetchImpl);
    expect(await port.upsert({ email: "a+b@example.com", contactId: null, unsubscribed: false })).toBe("ct_new");
    expect(calls).toEqual([
      { method: "PATCH", url: "https://api.resend.com/contacts/a%2Bb%40example.com", body: { unsubscribed: false } },
      {
        method: "POST",
        url: "https://api.resend.com/contacts",
        body: { email: "a+b@example.com", unsubscribed: false },
      },
    ]);

    const ok = fakeFetch(() => Response.json({ object: "contact", id: "ct_1" }));
    expect(
      await new ResendContacts("re_test", ok.fetchImpl).upsert({
        email: "x@y.z",
        contactId: "ct_1",
        unsubscribed: true,
      })
    ).toBe("ct_1");
    expect(ok.calls).toEqual([
      { method: "PATCH", url: "https://api.resend.com/contacts/ct_1", body: { unsubscribed: true } },
    ]);
  });

  it("unsubscribe and remove answer false for a contact Resend doesn't have", async () => {
    const { calls, fetchImpl } = fakeFetch(() => new Response("{}", { status: 404 }));
    const port = new ResendContacts("re_test", fetchImpl);
    expect(await port.unsubscribe("ct_1")).toBe(false);
    expect(await port.remove("ct_1")).toBe(false);
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "PATCH https://api.resend.com/contacts/ct_1",
      "DELETE https://api.resend.com/contacts/ct_1",
    ]);
  });

  it("pages through a segment's contacts and a contact's segments", async () => {
    const { calls, fetchImpl } = fakeFetch((c) => {
      if (c.url.includes("/segments?"))
        return Response.json({ object: "list", data: [{ id: "seg_all" }], has_more: false });
      const second = c.url.includes("after=ct_2");
      return Response.json({
        object: "list",
        has_more: !second,
        data: second
          ? [{ id: "ct_3", email: "C@example.com", unsubscribed: true }]
          : [
              { id: "ct_1", email: "a@example.com", unsubscribed: false },
              { id: "ct_2", email: "b@example.com", unsubscribed: false },
            ],
      });
    });
    const port = new ResendContacts("re_test", fetchImpl);
    expect(await port.listSegment("seg_all")).toEqual([
      { id: "ct_1", email: "a@example.com", unsubscribed: false },
      { id: "ct_2", email: "b@example.com", unsubscribed: false },
      { id: "ct_3", email: "c@example.com", unsubscribed: true },
    ]);
    expect(calls.map((c) => c.url)).toEqual([
      "https://api.resend.com/contacts?segment_id=seg_all&limit=100",
      "https://api.resend.com/contacts?segment_id=seg_all&limit=100&after=ct_2",
    ]);
    expect(await port.segmentsOf("ct_1")).toEqual(["seg_all"]);
    expect(calls.at(-1)?.url).toBe("https://api.resend.com/contacts/ct_1/segments?limit=100");
  });

  it("adds to and removes from a segment by contact id", async () => {
    const { calls, fetchImpl } = fakeFetch(() => Response.json({ id: "seg_all" }));
    const port = new ResendContacts("re_test", fetchImpl);
    await port.addToSegment("ct_1", "seg_all");
    await port.removeFromSegment("ct_1", "seg_all");
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "POST https://api.resend.com/contacts/ct_1/segments/seg_all",
      "DELETE https://api.resend.com/contacts/ct_1/segments/seg_all",
    ]);
  });

  it("throws EmailSendError with the status only (retryable on 429 and 5xx), never the address", async () => {
    const port = (status: number) =>
      new ResendContacts(
        "re_test",
        fakeFetch(() => Response.json({ name: "validation_error", message: "a@example.com is invalid" }, { status }))
          .fetchImpl
      );
    const err = await port(422)
      .upsert({ email: "a@example.com", unsubscribed: false })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EmailSendError);
    expect((err as EmailSendError).retryable).toBe(false);
    expect((err as Error).message).toBe("Resend PATCH contacts responded 422 (validation_error)");
    expect(
      (
        (await port(429)
          .unsubscribe("x")
          .catch((e: unknown) => e)) as EmailSendError
      ).retryable
    ).toBe(true);
    expect(
      (
        (await port(503)
          .unsubscribe("x")
          .catch((e: unknown) => e)) as EmailSendError
      ).retryable
    ).toBe(true);
  });
});
