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
export let tg: WebApp | undefined;

export async function initializeTelegram() {
  let timer: number | undefined;
  try {
    await Promise.race([
      import("@twa-dev/sdk"),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(Error()), 15000);
      }),
    ]);
    tg = (window as Window & { Telegram?: { WebApp?: WebApp } }).Telegram
      ?.WebApp;
    if (!tg) throw Error();
    tg.ready();
    tg.expand();
    return tg;
  } catch {
    throw Error(
      "Не удалось загрузить или запустить модуль Telegram. Проверьте соединение и откройте приложение заново через /app.",
    );
  } finally {
    window.clearTimeout(timer);
  }
}

const expired = "Сеанс завершён. Откройте приложение через бота заново.";
function loginError(path: string, status: number) {
  if (status >= 200 && status < 300)
    return "Некорректный ответ сервера при входе. Обратитесь к администратору.";
  if (status === 403)
    return "Доступ к приложению закрыт. Уточните у администратора, включены ли вы в пилот.";
  if (status === 401)
    return path === "/session"
      ? "Сервер отклонил данные запуска Telegram. Закройте окно и получите новую кнопку через /app."
      : "Не удалось подтвердить профиль сотрудника. Откройте /app заново или проверьте привязку Telegram в ITSM.";
  if (status === 503 && path === "/session")
    return "Сервис авторизации временно недоступен. Попробуйте войти позже через /app.";
  return (
    "Ошибка сервера при входе (HTTP " +
    status +
    "). Попробуйте позже или сообщите администратору."
  );
}
const base = import.meta.env.VITE_API_BASE?.replace(/\/$/, "");
let token = "";
let revoked = false;
export async function api<T = unknown>(
  path: string,
  data?: object,
  progress?: (value: number) => void,
): Promise<T> {
  if (revoked) throw Error(expired);
  if (!base || !/^https:\/\/[^/]+\/web\/employee$/.test(base))
    throw Error("Не настроен HTTPS-адрес API");
  const signingIn = path === "/session" || path === "/me";
  return new Promise((resolve, reject) => {
    const req = new XMLHttpRequest();
    req.open(data ? "POST" : "GET", base + path);
    req.responseType = "json";
    req.timeout = signingIn ? 15000 : data instanceof FormData ? 180000 : 45000;
    if (token) req.setRequestHeader("Authorization", "Bearer " + token);
    if (data && !(data instanceof FormData))
      req.setRequestHeader("Content-Type", "application/json");
    if (progress)
      req.upload.onprogress = (e) => {
        if (e.lengthComputable)
          progress(Math.round((e.loaded * 100) / e.total));
      };
    req.onload = () => {
      if (revoked) return reject(Error(expired));
      if (
        req.status === 401 ||
        (req.status === 403 &&
          req.getResponseHeader("X-Employee-Session") === "revoked")
      ) {
        token = "";
        revoked = true;
        window.dispatchEvent(new Event("session-revoked"));
        if (!signingIn) return reject(Error(expired));
      }
      if (req.status >= 200 && req.status < 300 && req.response !== null)
        return resolve(req.response);
      if (signingIn) return reject(Error(loginError(path, req.status)));
      return reject(
        Error(
          req.status === 404
            ? "Ничего не найдено"
            : typeof req.response?.detail === "string"
              ? req.response.detail
              : "Операция не подтверждена. Проверьте данные в ITSM.",
        ),
      );
    };
    const hint = signingIn
      ? "Проверьте интернет и настройки VPN или прокси. Откройте приложение заново через /app."
      : "Проверьте состояние операции перед повтором.";
    req.onerror = () =>
      reject(Error("Не удалось связаться с сервером API. " + hint));
    req.ontimeout = () =>
      reject(Error("Сервер API не ответил вовремя. " + hint));
    req.send(
      data instanceof FormData ? data : data ? JSON.stringify(data) : null,
    );
  });
}
export async function login() {
  if (!tg?.initData?.trim())
    throw Error(
      "Telegram не передал данные для входа. Откройте приложение в личном чате с ботом сотрудников через /app.",
    );
  const session = await api<{ token: string }>("/session", {
    init_data: tg.initData,
  });
  if (!session?.token || typeof session.token !== "string")
    throw Error("Сервер не вернул токен сеанса. Обратитесь к администратору.");
  token = session.token;
  const profile = await api<Profile>("/me");
  if (typeof profile?.name !== "string" || !Array.isArray(profile.teams))
    throw Error(
      "Сервер не вернул профиль сотрудника. Обратитесь к администратору.",
    );
  return profile;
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
