// @vitest-environment jsdom
import { expect, it } from "vitest";
import { filterTickets, login, type Ticket } from "../src/api";
it("поиск по объекту с учётом статуса", () => {
  const list = [
    { number: 12345, office: "Арбат", state: "assigned" } as Ticket,
  ];
  expect(filterTickets(list, "арБ", "assigned")).toHaveLength(1);
  expect(filterTickets(list, "123", "resolved")).toHaveLength(0);
});
it("требует вход через Telegram", async () => {
  await expect(login()).rejects.toThrow("/app");
});
