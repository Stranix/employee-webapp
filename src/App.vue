<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import {
  Users,
  ListChecks,
  Headphones,
  UserRound,
  Search,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Clock3,
  RefreshCw,
  Wrench,
  Building2,
  Files,
  ArrowUpRight,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  CircleCheck,
  LifeBuoy,
  Paperclip,
} from "lucide-vue-next";
import {
  api,
  login,
  initializeTelegram,
  tg,
  filterTickets,
  names,
  type Ticket,
  type Profile,
} from "./api";
import ActionForm from "./ActionForm.vue";
import Staff from "./Staff.vue";
import Help from "./Help.vue";
import Documents from "./Documents.vue";
const profile = ref<Profile>(),
  list = ref<Ticket[]>([]),
  current = ref<Ticket>();
const screen = ref("list"),
  busy = ref(false),
  error = ref(""),
  message = ref(""),
  query = ref(""),
  state = ref(""),
  action = ref("");
const search = ref(""),
  results = ref<Record<string, string>[]>([]);
const nav = [
  { id: "list", title: "Заявки", icon: ListChecks },
  { id: "help", title: "Помощь", icon: Headphones },
  { id: "acts", title: "Акты", icon: Files },
  { id: "more", title: "Профиль", icon: UserRound },
];
const icons: Record<string, typeof Files> = {
  files: Paperclip,
  help: LifeBuoy,
  resolve: CircleCheck,
  comment: MessageSquare,
  time: Clock3,
  wait: PauseCircle,
  resume: PlayCircle,
  defect: Wrench,
};
const origin = ref("list");
const visible = computed(() =>
  filterTickets(list.value, query.value, state.value),
);
const states = computed(() => [
  ...new Map(list.value.map((t) => [t.state, t.status])).entries(),
]);
const ticketNumber = computed(() =>
  /^\d{5,6}$/.test(query.value.trim()) ? Number(query.value) : 0,
);
const labels: Record<string, string> = {
  serial_number: "Серийный номер",
  catalog_name: "Модель",
  sale_date: "Дата продажи",
  Name: "Ресторан",
  Code: "Код",
  Owner: "Владелец",
  gentelephone_number: "Телефон",
  AddressGUID: "Контакт",
  name: "Ресторан",
  genIP_REP_SRV: "IP",
  ExtCode: "Внешний код",
};
async function run(job: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  message.value = "";
  try {
    await job();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
function move(id: string) {
  screen.value = id;
  error.value = "";
  message.value = "";
  search.value = "";
  results.value = [];
  if (id === "list") tg?.BackButton?.hide();
  else tg?.BackButton?.show();
  window.scrollTo(0, 0);
}
async function load(id: string) {
  if (busy.value) return;
  move(id);
  if (id === "list" || id === "acts")
    await run(async () => {
      list.value = await api<Ticket[]>("/tickets");
      if (!states.value.some(([key]) => key === state.value)) state.value = "";
    });
}
function open(n: number, notice = "") {
  return run(async () => {
    if (screen.value === "acts" || screen.value === "list")
      origin.value = screen.value;
    current.value = await api<Ticket>("/tickets/" + n);
    move("ticket");
    message.value = notice;
  });
}
function start(id: string) {
  action.value = id;
  move("form");
}
const form = ref<{ canLeave: () => boolean }>();
const staff = ref<InstanceType<typeof Staff>>();
function back() {
  if (staff.value?.close()) return;
  if (busy.value || form.value?.canLeave() === false) return;
  if (screen.value === "form" && current.value) {
    const number = current.value.number;
    move("ticket");
    void open(number);
  } else if (screen.value === "ticket") void load(origin.value);
  else
    void load(
      ["hardware", "restaurants", "staff"].includes(screen.value)
        ? "more"
        : "list",
    );
}
async function lookup() {
  await run(async () => {
    results.value = [];
    const term = encodeURIComponent(search.value.trim());
    if (screen.value === "hardware")
      results.value = await api("/hardware?serial=" + term);
    else if (/^\d{2,4}$/.test(term)) {
      const code = term.padStart(4, "0");
      const rows = await api<Record<string, string>[]>(
        "/restaurants?name=" + code,
      );
      results.value = rows.filter(
        (row) => row.Code?.trim().padStart(4, "0") === code,
      );
    } else if (/^\d+$/.test(term))
      results.value = [await api("/restaurants/" + term)];
    else results.value = await api("/restaurants?name=" + term);
    if (!results.value.length) message.value = "Совпадений нет";
  });
}
onMounted(async () => {
  window.addEventListener("session-revoked", () => {
    profile.value = undefined;
    current.value = undefined;
    list.value = [];
    query.value = "";
    state.value = "";
    move("list");
    error.value = "Сеанс завершён. Откройте приложение через бота заново.";
  });
  await run(async () => {
    const telegram = await initializeTelegram();
    const theme = () =>
      (document.documentElement.dataset.theme =
        telegram.colorScheme || "light");
    theme();
    telegram.onEvent("themeChanged", theme);
    telegram.BackButton?.onClick(back);
    profile.value = await login();
  });
  if (!profile.value) return;
  const ticket = Number(new URLSearchParams(location.search).get("ticket"));
  if (ticket > 0) await open(ticket);
  else await load("list");
});
</script>
<template>
  <header>
    <div class="bar">
      <button v-if="screen !== 'list'" class="bare" @click="back">
        <ChevronLeft />Назад
      </button>
      <img v-else src="./logo.svg" alt="UCS-Service" width="106" height="32" />
      <strong>{{
        current && ["ticket", "form"].includes(screen)
          ? "№ " + current.number
          : "Сотрудники"
      }}</strong>
    </div>
  </header>
  <main>
    <p v-if="busy" class="notice" role="status">Загрузка…</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="message" class="notice" role="status">{{ message }}</p>
    <template v-if="profile">
      <template v-if="screen === 'list'">
        <div class="between">
          <h1>Мои заявки</h1>
          <button class="bare" aria-label="Обновить" @click="load('list')">
            <RefreshCw />
          </button>
        </div>
        <form
          class="search"
          @submit.prevent="ticketNumber && open(ticketNumber)"
        >
          <Search /><input
            v-model="query"
            type="search"
            aria-label="Поиск заявок"
            placeholder="Номер, объект или тема"
          />
        </form>
        <button v-if="ticketNumber" class="primary" @click="open(ticketNumber)">
          Открыть № {{ ticketNumber }} в ITSM <ArrowUpRight />
        </button>
        <div class="chips">
          <button :class="{ active: !state }" @click="state = ''">
            Все · {{ list.length }}</button
          ><button
            v-for="[key, title] in states"
            :key="key"
            :class="{ active: state === key }"
            @click="state = key"
          >
            {{ title }}
          </button>
        </div>
        <button
          class="ticket panel"
          v-for="t in visible"
          :key="t.number"
          @click="open(t.number)"
        >
          <span class="between"
            ><small>№ {{ t.number }}</small
            ><span class="badge" :class="t.state">{{ t.status }}</span></span
          >
          <strong>{{ t.title }}</strong><span class="line"
            ><MapPin />{{ t.office || t.client }}</span
          >
          <span class="line"
            ><Clock3 />Внутренний SLA · {{ t.sla }}<ChevronRight class="right"
          /></span>
        </button>
        <p v-if="!busy && !error && !visible.length">
          Заявок по этим условиям нет
        </p>
      </template>
      <template v-else-if="screen === 'ticket' && current">
        <div class="hero">
          <img
            v-if="/касс|принтер|печат|чек/i.test(current.title)"
            class="printer"
            alt=""
            src="./printer.svg"
          />
          <span class="badge">{{ current.status }}</span>
          <h1>{{ current.title }}</h1>
          <div class="line">
            <MapPin />{{ current.office || "Объект не указан" }}
          </div>
          <div class="line"><Clock3 />Внутренний SLA · {{ current.sla }}</div>
          <div class="line"><Clock3 />Внешний SLA · {{ current.external }}</div>
        </div>
        <section class="panel">
          <small>{{ current.client }}</small>
          <p class="pre">{{ current.description }}</p>
          <small>Ответственный · {{ current.owner || "Не назначен" }}</small>
        </section>
        <p v-if="!current.actions.length" class="notice">Только просмотр</p>
        <button
          v-if="current.actions.includes('avr')"
          class="primary"
          @click="start('avr')"
        >
          <Files />Сформировать АВР
        </button>
        <section v-if="current.actions.length" class="panel rows">
          <button
            v-for="id in current.actions.filter((k) => k !== 'avr')"
            :key="id"
            @click="start(id)"
          >
            <component :is="icons[id]" class="action-icon" />{{ names[id]
            }}<ChevronRight class="right" />
          </button>
        </section>
      </template>
      <template v-else-if="screen === 'form' && current">
        <Documents v-if="action === 'files'" ref="form" :ticket="current" />
        <ActionForm
          v-else
          ref="form"
          :ticket="current"
          :profile="profile"
          :action="action"
          @done="open(current.number, $event)"
          @files="start('files')"
        />
      </template>
      <Staff
        v-else-if="screen === 'staff' && profile.admin"
        ref="staff"
        :roles-enabled="!!profile.admin_teams"
      />
      <Help
        v-else-if="screen === 'help'"
        :admin="profile.admin"
        :admin-teams="profile.admin_teams"
      />
      <template v-else-if="screen === 'acts'">
        <h1>Акты по заявкам</h1>
        <p v-if="!busy && !error && !list.length">Нет назначенных заявок</p>
        <button
          class="ticket panel"
          v-for="t in list"
          :key="t.number"
          @click="open(t.number)"
        >
          <span class="between"
            ><small>№ {{ t.number }}</small
            ><ChevronRight
          /></span>
          <strong>{{ t.title }}</strong><span class="line"
            ><Files />{{
              t.actions.includes("avr")
                ? "Сформировать или прикрепить"
                : "Прикрепить документы"
            }}</span
          >
          <small v-for="d in t.defects" :key="d.id">{{ d.title }}<br /></small>
        </button>
      </template>
      <template v-else-if="screen === 'more'">
        <h1>Профиль</h1>
        <section class="panel">
          <strong>{{ profile.name }}</strong>
          <p>{{ profile.position }}</p>
          <small>{{ profile.teams.join(" · ") }}</small>
        </section>
        <template v-if="profile.admin">
          <h2>Администрирование</h2>
          <section class="panel rows">
            <button @click="move('staff')">
              <Users />Сотрудники<ChevronRight class="right" />
            </button>
          </section>
        </template>
        <h2>Справочники</h2>
        <section class="panel rows">
          <button @click="move('hardware')">
            <Wrench />Оборудование<ChevronRight class="right" /></button
          ><button @click="move('restaurants')">
            <Building2 />Рестораны<ChevronRight class="right" />
          </button>
        </section>
      </template>
      <template v-else>
        <h1>{{ screen === "hardware" ? "Оборудование" : "Рестораны" }}</h1>
        <form @submit.prevent="lookup">
          <label
            >{{
              screen === "hardware"
                ? "Серийный номер"
                : "Название, код ресторана или полный код"
            }}<input required v-model="search" maxlength="100" /></label
          ><button class="primary"><Search />Найти</button>
        </form>
        <section class="panel" v-for="(row, i) in results" :key="i">
          <template v-for="(val, key) in row" :key="key"
            ><p v-if="val">{{ labels[key] || key }} · {{ val }}</p></template
          >
        </section>
      </template>
    </template>
  </main>
  <nav v-if="profile && ['list', 'help', 'more', 'acts'].includes(screen)">
    <button
      v-for="n in nav"
      :key="n.id"
      :class="{ selected: screen === n.id }"
      @click="load(n.id)"
    >
      <component :is="n.icon" />{{ n.title }}
    </button>
  </nav>
</template>
