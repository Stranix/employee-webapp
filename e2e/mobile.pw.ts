import { test, expect } from "@playwright/test";
const ticket = {
  number: 48216,
  title: "Касса не печатает чеки",
  state: "inprogress",
  status: "В работе",
  office: "Тестовый объект",
  description: "Проверить принтер",
  owner: "Инженер",
  sla: "24.12.2026 15:00",
  external: "24.12.2026 17:00",
  arrival: "2026-12-24T11:00",
  departure: "2026-12-24T12:00",
  report: "Ремонт",
  actions: [
    "avr",
    "defect",
    "time",
    "comment",
    "resolve",
    "files",
    "help",
    "wait",
  ],
  defects: [],
  teams: ["irb"],
  snapshot: "s",
};
test.beforeEach(async ({ page }) => {
  await page.route("https://telegram.org/**", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: 'window.Telegram={WebApp:{initData:"test",ready(){},expand(){},onEvent(){}}}',
    }),
  );
  await page.route("https://test.invalid/**", (r) => {
    const path = new URL(r.request().url()).pathname.split("/employee")[1];
    const responses: Record<string, unknown> = {
      "/session": { token: "demo" },
      "/me": { name: "Инженер", teams: [], codes: { resolved: "Решено" } },
      "/tickets": [ticket],
      "/tickets/48216": ticket,
      "/tickets/48217": { ...ticket, number: 48217, actions: [] },
      "/uploads": {
        done: true,
        files: [{ name: "act.pdf", status: "uploaded" }],
      },
      "/help": [],
    };
    return r.fulfill({
      json:
        path === "/uploads" && r.request().method() === "GET"
          ? []
          : responses[path] || {},
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization,content-type",
      },
    });
  });
});
test("Список и завершение на телефоне", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("UCS-Service · Сотрудники");
  await expect(page.getByRole("banner")).toHaveText("Сотрудники");
  await expect(page.getByText(ticket.title)).toBeVisible();
  await page.screenshot({ path: "test-results/list.png" });
  await page.getByText(ticket.title).click();
  await expect(page.getByText("Сформировать АВР")).toBeVisible();
  await page.screenshot({ path: "test-results/ticket.png", fullPage: true });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.getByText("Завершить заявку").click();
  await page.getByText("Проверить", { exact: true }).click();
  await page.getByText("Подтвердить решение").click();
  await expect(page.getByText("Решение передано клиенту.")).toBeVisible();
});
test("При отзыве доступа экран очищается", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(ticket.title)).toBeVisible();
  await page.route("https://test.invalid/web/employee/tickets", (r) =>
    r.fulfill({
      status: 403,
      json: { detail: "Доступ закрыт" },
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization",
        "Access-Control-Expose-Headers": "X-Employee-Session",
        "X-Employee-Session": "revoked",
      },
    }),
  );
  await page.getByRole("button", { name: "Обновить" }).click();
  await expect(page.getByText(/Сеанс завершён/)).toBeVisible();
  await expect(page.getByText(ticket.title)).toHaveCount(0);
});
test("Чужая карточка только для чтения", async ({ page }) => {
  await page.goto("/?ticket=48217");
  await expect(page.getByText("Только просмотр")).toBeVisible();
  await expect(page.getByText("Сформировать АВР")).toHaveCount(0);
});
test("Несколько устройств и пакет", async ({ page }) => {
  await page.goto("/?ticket=48216");
  await page.getByText("Акт неисправности").click();
  await page.getByText("+ Добавить устройство").click();
  await expect(page.getByText("Устройство 2")).toBeVisible();
  page.on("dialog", (d) => d.accept());
  await page.getByText("Назад").click();
  await page.getByText("Прикрепить документы").click();
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "act.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    });
  await page.getByText("Загрузить документы").click();
  await expect(page.getByText(/Пакет принят/)).toBeVisible();
});
test("После обрыва повторяется только недостающий файл", async ({ page }) => {
  const slots: string[] = [];
  await page.route(
    "https://test.invalid/web/employee/uploads/parts/**",
    (r) => {
      const request = r.request();
      const headers = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization,content-type",
      };
      if (request.method() === "GET")
        return r.fulfill({ headers, json: slots.length ? [0] : [] });
      const slot = new URL(request.url()).pathname.split("/").pop()!;
      slots.push(slot);
      if (slots.length === 2) return r.abort();
      return r.fulfill({ headers, json: { slot } });
    },
  );
  await page.route("**/uploads/*/confirm", (r) =>
    r.fulfill({
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization,content-type",
      },
      json: { files: [{ name: "a.pdf", status: "uploaded" }], done: true },
    }),
  );
  await page.route(/\/uploads\/[\da-f-]+$/, (r) =>
    r.fulfill({ status: 404, headers: { "Access-Control-Allow-Origin": "*" } }),
  );
  await page.goto("/?ticket=48216");
  await page.getByText("Прикрепить документы").click();
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles(
      ["a.pdf", "b.pdf"].map((name) => ({
        name,
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4"),
      })),
    );
  await page.getByText("Загрузить документы").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByText("Загрузить документы").click();
  await expect(page.getByText(/Пакет принят/)).toBeVisible();
  expect(slots).toEqual(["0", "1", "1"]);
});
test("Администрирование скрыто", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Помощь", { exact: true }).click();
  await expect(page.getByText("Нет обращений")).toBeVisible();
  await expect(page.getByText("Управление")).toHaveCount(0);
  await page.getByText("Профиль", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Сотрудники" })).toHaveCount(0);
});

test("Администратор назначает пилот и две команды", async ({ page }) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization,content-type",
  };
  const members = Array.from({ length: 50 }, (_, i) => ({
    tg: 100 + i,
    name: "Сотрудник " + i,
    teams: [],
    uuid: "employee$" + i,
    pilot: false,
    revision: 0,
    admin: false,
  }));
  await page.route("https://test.invalid/web/employee/me", (r) =>
    r.fulfill({
      headers,
      json: { name: "Админ", admin: true, teams: [], codes: {} },
    }),
  );
  await page.route("https://test.invalid/web/employee/staff", (r) =>
    r.fulfill({ headers, json: { mode: "pilot", members } }),
  );
  let saved;
  await page.route("https://test.invalid/web/employee/staff/149", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ headers });
    saved = r.request().postDataJSON();
    return r.fulfill({
      headers,
      json: { ...members[49], ...saved, revision: 1 },
    });
  });
  await page.goto("/");
  await page.getByText("Профиль", { exact: true }).click();
  await page.getByRole("button", { name: "Сотрудники" }).click();
  await page.getByPlaceholder("ФИО или Telegram ID").fill("149");
  await page.getByRole("button", { name: /Сотрудник 49/ }).click();
  for (const label of ["Участник пилота", "IRB", "BK"])
    await page.getByLabel(label, { exact: true }).check();
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByRole("status")).toContainText("Сохранено");
  expect(saved).toEqual({
    uuid: "employee$49",
    revision: 0,
    pilot: true,
    teams: ["irb", "bk"],
  });
  await expect(page.getByText("IRB · BK · 149")).toBeVisible();
});

test("Поиск по коду ресторана, названию и полному коду", async ({ page }) => {
  await page.route("https://test.invalid/web/employee/restaurants**", (r) => {
    const url = new URL(r.request().url());
    const term = url.searchParams.get("name");
    const rows = [
      { Name: "Центр", Code: "42" },
      { Name: "Зал 0042", Code: "1042" },
    ];
    const json = url.pathname.endsWith("/74011111")
      ? { name: "Полный код" }
      : term === "0042"
        ? rows
        : term === "1234"
          ? [{ Name: "Север", Code: "1234" }]
          : term === "Центр"
            ? [rows[0]]
            : [];
    return r.fulfill({
      json,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization,content-type",
      },
    });
  });
  await page.goto("/");
  await page.getByText("Профиль", { exact: true }).click();
  await page.getByText("Рестораны", { exact: true }).click();
  for (const [term, expected] of [
    ["1234", "Север"],
    [" 0042 ", "Центр"],
    ["42", "Центр"],
    ["Центр", "Центр"],
    ["74011111", "Полный код"],
    ["9999", "Совпадений нет"],
  ]) {
    await page.getByRole("textbox").fill(term);
    await page.getByRole("button", { name: "Найти" }).click();
    await expect(
      page.getByText(expected, { exact: false }).first(),
    ).toBeVisible();
    await expect(page.getByText(/Зал 0042/)).toHaveCount(0);
  }
});
