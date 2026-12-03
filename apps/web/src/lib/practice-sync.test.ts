import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// practice-sync runs in the browser; here fetch and document.cookie are stubbed and storage is absent (every storage
// call is guarded). The module caches its first sync per page load, so each test loads a fresh copy.

/** The readable entitlement hint a signed-in reader has (features/entitlements/cookies.ts). */
const HINT = "tts_ent_hint=1767225600.free.0";
const setCookies = (cookie: string) => vi.stubGlobal("document", { cookie });

/** A response whose body records whether the client cancelled it (`res.bodyUsed` says whether it was read). */
function tracked(status: number, body: unknown = { error: "x" }) {
  const state = { cancelled: false };
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
    cancel() {
      state.cancelled = true;
    },
  });
  const res = new Response(stream, { status, headers: { "content-type": "application/json" } });
  return { res, state };
}

const load = async () => {
  vi.resetModules();
  return import("./practice-sync");
};

describe("practice-sync releases every response", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setCookies(`theme=dark; ${HINT}`);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("cancels the body of a 401 from GET /api/practice (stale hint, session gone)", async () => {
    const reply = tracked(401);
    fetchMock.mockResolvedValueOnce(reply.res);
    const { syncPractice } = await load();
    await expect(syncPractice()).resolves.toBe("browser");
    await vi.waitFor(() => expect(reply.state.cancelled).toBe(true));
  });

  it("cancels the body of any other failed pull", async () => {
    const reply = tracked(503);
    fetchMock.mockResolvedValueOnce(reply.res);
    const { syncPractice } = await load();
    await expect(syncPractice()).resolves.toBe("browser");
    await vi.waitFor(() => expect(reply.state.cancelled).toBe(true));
  });

  it("releases the replies to writes it does not read", async () => {
    const pullReply = tracked(200, { ratings: {} });
    const writeReply = tracked(200, { ok: true });
    fetchMock.mockResolvedValueOnce(pullReply.res).mockResolvedValueOnce(writeReply.res);
    const { pushRating } = await load();
    await expect(pushRating("q-1", 4)).resolves.toBe("account");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(pullReply.res.bodyUsed).toBe(true);
    await vi.waitFor(() => expect(writeReply.state.cancelled).toBe(true));
  });
});

describe("practice-sync asks the account only when signed in", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => vi.stubGlobal("fetch", fetchMock));
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("signed out (no hint cookie): no request, data stays in the browser", async () => {
    setCookies("theme=dark; tts_other=1");
    const { syncPractice, pushRating } = await load();
    await expect(syncPractice()).resolves.toBe("browser");
    await expect(pushRating("q-1", 4)).resolves.toBe("browser");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signed out with a cleared (empty) hint, or no document: no request", async () => {
    setCookies("tts_ent_hint=");
    await expect((await load()).syncPractice()).resolves.toBe("browser");
    vi.stubGlobal("document", undefined);
    await expect((await load()).syncPractice()).resolves.toBe("browser");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signed in, free or Pro: pulls from the account and sends ratings", async () => {
    for (const hint of ["tts_ent_hint=1767225600.free.0", "tts_ent_hint=1767225600.pro.0"]) {
      fetchMock.mockReset();
      setCookies(hint);
      fetchMock
        .mockResolvedValueOnce(Response.json({ ratings: {} }))
        .mockResolvedValueOnce(Response.json({ ok: true }));
      const { pushRating } = await load();
      await expect(pushRating("q-1", 4)).resolves.toBe("account");
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api/practice", "/api/practice/ratings"]);
    }
  });

  it("after sign-in (the next page load has the hint): sync resumes", async () => {
    setCookies("");
    await expect((await load()).syncPractice()).resolves.toBe("browser");
    expect(fetchMock).not.toHaveBeenCalled();
    setCookies(HINT);
    fetchMock.mockResolvedValueOnce(Response.json({ ratings: {} }));
    await expect((await load()).syncPractice()).resolves.toBe("account");
    expect(fetchMock).toHaveBeenCalledWith("/api/practice");
  });
});
