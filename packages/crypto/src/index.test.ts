import { describe, expect, it } from "vitest";
import { canonicalizeJson, createPlanHash } from ".";

describe("canonicalizeJson", () => {
  it("sorts object keys deterministically", () => {
    expect(canonicalizeJson({ b: 2, a: 1 })).toBe('{"a":1,"b":2}');
  });

  it("produces stable hashes for equivalent objects", () => {
    expect(createPlanHash({ b: 2, a: 1 })).toBe(createPlanHash({ a: 1, b: 2 }));
  });
});
