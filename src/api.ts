export interface Ticket {
  number: number;
  title: string;
  state: string;
  status: string;
  office: string;
  client: string;
  owner: string;
  sla: string;
  external: string;
  description: string;
  actions: string[];
  report: string;
  snapshot: string;
  arrival: string;
  departure: string;
  teams: string[];
  defects: { id: string; title: string }[];
}
export interface Profile {
  name: string;
  position: string;
  teams: string[];
  admin: boolean;
  admin_teams?: string[];
  codes: Record<string, string>;
}
export interface RequestItem {
  number: number;
  team: string;
  text: string;
  created: number;
  mine: boolean;
  status?: "pending" | "in_work";
  started?: number | null;
  engineer: string;
  performer: string;
  actions: string[];
}
export interface Batch {
  id: string;
  number: number;
  done: boolean;
  delivery: string;
  files: { name: string; status: string }[];
}
type WebApp = {
  initData: string;
  ready(): void;
  expand(): void;
  colorScheme: string;
  onEvent(n: string, cb: () => void): void;
  enableClosingConfirmation?(): void;
  disableClosingConfirmation?(): void;
  BackButton?: { show(): void; hide(): void; onClick(cb: () => void): void };
};
export const tg = (window as Window & { Telegram?: { WebApp: WebApp } })
  .Telegram?.WebApp;
const base = import.meta.env.VITE_API_BASE?.replace(/\/$/, "");
let token = "";
let revoked = false;
export async function api<T = unknown>(
  path: string,
  data?: object,
  progress?: (value: number) => void,
): Promise<T> {
  if (revoked)
    throw Error("Сеанс завершён. Откройте приложение через бота заново.");
  if (!base || !/^https:\/\/[^/]+\/web\/employee$/.test(base))
    throw Error("Не настроен HTTPS-адрес API");
  return new Promise((resolve, reject) => {
    const req = new XMLHttpRequest();
    req.open(data ? "POST" : "GET", base + path);
    req.responseType = "json";
    req.timeout = data instanceof FormData ? 180000 : 45000;
    if (token) req.setRequestHeader("Authorization", "Bearer " + token);
    if (data && !(data instanceof FormData))
      req.setRequestHeader("Content-Type", "application/json");
    if (progress)
      req.upload.onprogress = (e) => {
        if (e.lengthComputable)
          progress(Math.round((e.loaded * 100) / e.total));
      };
    req.onload = () => {
      if (
        req.status === 401 ||
        (req.status === 403 &&
          req.getResponseHeader("X-Employee-Session") === "revoked")
      ) {
        token = "";
        revoked = true;
        window.dispatchEvent(new Event("session-revoked"));
      }
      if (revoked)
        return reject(
          Error("Сеанс завершён. Откройте приложение через бота заново."),
        );
      if (req.status >= 200 && req.status < 300 && req.response !== null)
        resolve(req.response);
      else
        reject(
          Error(
            req.status === 401
              ? "Сеанс завершён. Откройте приложение через бота заново."
              : req.status === 404
                ? "Ничего не найдено"
                : typeof req.response?.detail === "string"
                  ? req.response.detail
                  : "Операция не подтверждена. Проверьте данные в ITSM.",
          ),
        );
    };
    req.onerror = req.ontimeout = () =>
      reject(
        Error(
          "Нет ответа сервера. Проверьте состояние операции перед повтором.",
        ),
      );
    req.send(
      data instanceof FormData ? data : data ? JSON.stringify(data) : null,
    );
  });
}
export async function login() {
  if (!tg?.initData)
    throw Error(
      "Откройте приложение в личном чате с ботом сотрудников через /app.",
    );
  token = (await api<{ token: string }>("/session", { init_data: tg.initData }))
    .token;
  return api<Profile>("/me");
}
export const names: Record<string, string> = {
  comment: "Добавить комментарий",
  time: "Время выезда",
  wait: "Перевести в ожидание",
  resume: "Вернуть в работу",
  avr: "Сформировать АВР",
  defect: "Акт неисправности",
  files: "Прикрепить документы",
  resolve: "Завершить заявку",
  help: "Запросить помощь",
  take: "Взять в работу",
  close: "Оказать помощь",
  manual: "Закрыть с учётом времени",
  drop: "Снять без трудозатрат",
  resend: "Отправить кнопку закрытия",
};
export function filterTickets(list: Ticket[], query: string, state: string) {
  return list.filter(
    (t) =>
      (!state || state === t.state) &&
      [t.number, t.office, t.title, t.description]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
}
