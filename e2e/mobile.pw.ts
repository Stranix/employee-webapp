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
const launch =
  "#tgWebAppVersion=8.0&tgWebAppPlatform=tdesktop&tgWebAppData=query_id%3Ddemo%26auth_date%3D123";
test.beforeEach(async ({ page }) => {
  await page.route("https://telegram.org/**", (r) => r.abort());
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
  await page.goto("/" + launch);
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
  await page.goto("/" + launch);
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
  await page.goto("/?ticket=48217" + launch);
  await expect(page.getByText("Только просмотр")).toBeVisible();
  await expect(page.getByText("Сформировать АВР")).toHaveCount(0);
});
test("Несколько устройств и пакет", async ({ page }) => {
  await page.goto("/?ticket=48216" + launch);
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
  await page.goto("/?ticket=48216" + launch);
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
  await page.goto("/" + launch);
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
      json: {
        name: "Админ",
        admin: true,
        admin_teams: [],
        teams: [],
        codes: {},
      },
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
  await page.goto("/" + launch);
  await page.getByText("Профиль", { exact: true }).click();
  await page.getByRole("button", { name: "Сотрудники" }).click();
  await page.getByPlaceholder("ФИО или Telegram ID").fill("149");
  await page.getByRole("button", { name: /Сотрудник 49/ }).click();
  await page.getByLabel("Участник пилота").check();
  await page.getByLabel("IRB", { exact: true }).selectOption("admin");
  await page.getByLabel("BK", { exact: true }).selectOption("member");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByRole("status")).toContainText("Сохранено");
  expect(saved).toEqual({
    uuid: "employee$49",
    revision: 0,
    pilot: true,
    teams: ["irb", "bk"],
    admin_teams: ["irb"],
  });
  await expect(page.getByText("IRB (админ) · BK · 149")).toBeVisible();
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
  await page.goto("/" + launch);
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

test("Администратор IRB видит работу команды и отдельно свои обращения", async ({
  page,
}) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization,content-type",
  };
  const start = Math.floor(Date.now() / 1000) - 900;
  const common = {
    created: start - 120,
    started: start,
    engineer: "Заявитель",
    mine: false,
    status: "in_work",
  };
  const items = [
    {
      ...common,
      number: 59871,
      team: "irb",
      text: "Не печатается чек",
      performer: "Инженер 1",
      actions: ["manual", "resend", "drop"],
    },
    {
      ...common,
      number: 59872,
      team: "bk",
      text: "Проверить терминал",
      performer: "Инженер 2",
      actions: ["close"],
    },
    {
      ...common,
      number: 59873,
      team: "bk",
      text: "Замена ленты",
      performer: "",
      started: null,
      status: "pending",
      actions: ["take"],
    },
  ];
  await page.route("https://test.invalid/web/employee/me", (r) =>
    r.fulfill({
      headers,
      json: {
        name: "Сотрудник",
        admin: false,
        admin_teams: ["irb"],
        teams: [],
        codes: {},
      },
    }),
  );
  await page.route("https://test.invalid/web/employee/help", (r) =>
    r.fulfill({ headers, json: items }),
  );
  await page.route("https://test.invalid/web/employee/stats?*", (r) =>
    r.fulfill({
      headers,
      json: {
        created: 3,
        closed: 2,
        wait: 60,
        work: 180,
        teams: { irb: 3 },
        performers: {},
        offices: {},
      },
    }),
  );
  await page.goto("/" + launch);
  await page.getByText("Помощь", { exact: true }).click();
  const button = (name: RegExp) => page.getByRole("button", { name });
  await expect(page.getByText("Замена ленты")).toBeVisible();
  await expect(button(/Управление/)).toBeInViewport({ ratio: 1 });
  await button(/^В работе/).click();
  await expect(page.getByText("Не печатается чек")).toBeVisible();
  await expect(page.getByText("Проверить терминал")).toHaveCount(0);
  await expect(page.getByText("Оказать помощь")).toHaveCount(0);
  await page.screenshot({ path: "test-results/team-help.png" });
  await button(/Лично мои/).click();
  await expect(page.getByText("Проверить терминал")).toBeVisible();
  await button(/Управление/).click();
  await expect(button(/Снять без трудозатрат/)).toBeVisible();
  await expect(page.getByText("Проверить терминал")).toHaveCount(0);
  await button(/Статистика/).click();
  await expect(page.getByText("Создано · 3")).toBeVisible();
  await expect(page.locator("select option")).toHaveText([
    "Мои показатели",
    "Мои команды",
    "IRB",
  ]);
  await page.locator("select").selectOption("irb");
  const report = page.waitForRequest(
    (r) => r.method() === "GET" && r.url().includes("team=irb"),
  );
  await button(/Показать/).click();
  await report;
  await page.getByRole("navigation").getByText("Профиль").click();
  await expect(button(/^Сотрудники/)).toHaveCount(0);
});

test("Главный администратор фильтрует работу нескольких команд", async ({
  page,
}) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization,content-type",
  };
  await page.route("https://test.invalid/web/employee/me", (r) =>
    r.fulfill({
      headers,
      json: {
        name: "Админ",
        admin: true,
        admin_teams: [],
        teams: [],
        codes: {},
      },
    }),
  );
  await page.route("https://test.invalid/web/employee/help", (r) =>
    r.fulfill({
      headers,
      json: ["irb", "bk"].map((team, i) => ({
        team,
        number: 55500 + i,
        text: "Запрос " + team,
        status: "in_work",
        created: 120,
        performer: "Исполнитель",
        engineer: "Автор",
        actions: ["resend", "manual", "drop"],
      })),
    }),
  );
  await page.goto("/" + launch);
  await page.getByText("Помощь", { exact: true }).click();
  await page.getByRole("button", { name: /^В работе/ }).click();
  await expect(page.getByText(/Запрос (irb|bk)/)).toHaveCount(2);
  await page.getByLabel("Команда помощи").selectOption("bk");
  await expect(page.getByText("Запрос bk")).toBeVisible();
  await expect(page.getByText("Запрос irb")).toHaveCount(0);
  await page.getByRole("button", { name: /Лично мои/ }).click();
  await expect(page.getByText("Нет обращений")).toBeVisible();
});

test("Без параметров Telegram вход не отправляется", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/session")) requests.push(r.url());
  });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText(
    "Telegram не передал данные",
  );
  expect(requests).toEqual([]);
});

for (const [status, message] of [
  [401, "Сервер отклонил данные запуска"],
  [403, "Доступ к приложению закрыт"],
  [503, "Сервис авторизации временно недоступен"],
  [0, "Не удалось связаться с сервером API"],
] as const) {
  test("Диагностика входа " + status, async ({ page }) => {
    await page.route("https://test.invalid/web/employee/session", (r) => {
      const headers = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "content-type",
        "Access-Control-Expose-Headers": "X-Employee-Session",
      };
      if (r.request().method() === "OPTIONS") return r.fulfill({ headers });
      if (!status) return r.abort();
      return r.fulfill({
        status,
        headers: { ...headers, "X-Employee-Session": "revoked" },
        json: { detail: "private" },
      });
    });
    await page.goto("/" + launch);
    await expect(page.getByRole("alert")).toContainText(message);
    await expect(page.getByRole("alert")).not.toContainText("private");
  });
}
