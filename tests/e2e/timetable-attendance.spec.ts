import { expect, test } from "@playwright/test";

test.describe("Phase 16 timetable and attendance routes", () => {
  test("serve Cache-Control no-store and Referrer-Policy no-referrer headers", async ({
    request,
  }) => {
    for (const routePath of ["/timetable", "/attendance"]) {
      const res = await request.get(routePath);
      expect(res.status()).toBe(200);
      expect(res.headers()["cache-control"]).toContain("no-store");
      expect(res.headers()["referrer-policy"]).toBe("no-referrer");
    }
  });
});
