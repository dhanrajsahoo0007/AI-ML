import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// practice-sync runs in the browser; here fetch is stubbed and storage is absent (every storage call is guarded).
// The module caches its first sync per page load, so each test loads a fresh copy.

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
  beforeEach(() => vi.stubGlobal("fetch", fetchMock));
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("cancels the body of a 401 from GET /api/practice (signed out)", async () => {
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
