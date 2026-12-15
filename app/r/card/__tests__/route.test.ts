import { describe, expect, it } from "vitest";
import { GET } from "@/app/r/card/route";

const at = (query: string) => GET(new Request(`https://www.mpillow.com/r/card${query}`));

describe("GET /r/card", () => {
  it("sends the customer to their Result page with its token", async () => {
    const res = await at("?i=388c8d7155d848c89944378fbe5de450&t=89af4810c3cc43d4a4d3cf1e59c85612");
    expect(res.status).toBe(302);
    const to = new URL(res.headers.get("location")!);
    expect(to.pathname).toBe("/results/388c8d71-55d8-48c8-9944-378fbe5de450");
    expect(to.searchParams.get("token")).toBe("89af4810-c3cc-43d4-a4d3-cf1e59c85612");
  });

  it("goes home, and nowhere else, on anything malformed", async () => {
    const res = await at("?i=https://evil.example&t=x");
    const to = new URL(res.headers.get("location")!);
    expect(to.pathname).toBe("/");
    expect(to.hostname).not.toBe("evil.example");
  });
});
