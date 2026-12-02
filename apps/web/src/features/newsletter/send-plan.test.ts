import { describe, expect, it } from "vitest";
import { identityBlocker, sendBlocker } from "./send/plan";

describe("send rules", () => {
  it("never sends an issue twice", () => {
    expect(sendBlocker({ slug: "x", status: "sent" }, "test")).toMatch(/already sent/);
    expect(sendBlocker({ slug: "x", status: "sent" }, "broadcast")).toMatch(/already sent/);
  });
  it("the real send needs status: scheduled; the test send doesn't", () => {
    expect(sendBlocker({ slug: "x", status: "draft" }, "broadcast")).toMatch(/scheduled/);
    expect(sendBlocker({ slug: "x", status: "draft" }, "test")).toBeNull();
    expect(sendBlocker({ slug: "x", status: "scheduled" }, "broadcast")).toBeNull();
  });
  it("the real send needs the seller's name and postal address; the test send doesn't", () => {
    expect(identityBlocker(["SELLER_ADDRESS", "PRICE_MONTHLY_USD"], "broadcast")).toMatch(/SELLER_ADDRESS/);
    expect(identityBlocker(["SELLER_LEGAL_NAME", "SELLER_CITY_STATE"], "broadcast")).toMatch(
      /SELLER_LEGAL_NAME, SELLER_CITY_STATE/
    );
    expect(identityBlocker(["SELLER_ADDRESS"], "test")).toBeNull();
    expect(identityBlocker(["PRICE_MONTHLY_USD", "EFFECTIVE_DATE"], "broadcast")).toBeNull();
    expect(identityBlocker([], "broadcast")).toBeNull();
  });
});
