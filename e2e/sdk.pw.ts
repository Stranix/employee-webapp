import { test, expect } from "@playwright/test";

// Serve only the checked-in Pages build and synthetic API responses.
const site = "https://preview.invalid/employee-webapp/";
for (const missing of [false, true]) {
  test(
    missing
      ? "Сборка сообщает о недоступном модуле Telegram"
      : "Сборка запускается без запросов к telegram.org",
    async ({ page }) => {
      const unexpected: string[] = [];
      const sessions: unknown[] = [];
      let scripts = 0;
      await page.route("**/*", (route) => {
        const req = route.request();
        const url = new URL(req.url());
        if (req.url().startsWith(site)) {
          const asset = url.pathname.slice("/employee-webapp/".length);
          if (!asset) return route.fulfill({ path: "docs/index.html" });
          if (/^assets\/[\w.-]+$/.test(asset)) {
            if (asset.endsWith(".js") && ++scripts === 2 && missing)
              return route.abort();
            return route.fulfill({ path: "docs/" + asset });
          }
        }
        if (
          url.pathname.startsWith("/web/employee/") &&
          url.hostname !== "telegram.org"
        ) {
          const headers = {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "authorization,content-type",
          };
          if (req.method() === "OPTIONS") return route.fulfill({ headers });
          if (url.pathname.endsWith("/session")) {
            sessions.push(req.postDataJSON());
            return route.fulfill({ headers, json: { token: "demo" } });
          }
          if (url.pathname.endsWith("/me"))
            return route.fulfill({
              headers,
              json: { name: "Тест", teams: [], codes: {} },
            });
          if (url.pathname.endsWith("/tickets"))
            return route.fulfill({ headers, json: [] });
        }
        unexpected.push(url.hostname);
        return route.abort();
      });
      await page.goto(
        site +
          "#tgWebAppVersion=8.0&tgWebAppPlatform=tdesktop&tgWebAppData=query_id%3Ddemo%26auth_date%3D123",
      );
      if (missing)
        await expect(page.getByRole("alert")).toContainText("модуль Telegram");
      else
        await expect(
          page.getByRole("heading", { name: "Мои заявки" }),
        ).toBeVisible();
      expect(sessions).toEqual(
        missing ? [] : [{ init_data: "query_id=demo&auth_date=123" }],
      );
      expect(unexpected).toEqual([]);
    },
  );
}
