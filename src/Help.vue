<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import { api, names, type RequestItem } from "./api";
const props = defineProps<{ admin: boolean; adminTeams?: string[] }>();
const managed = computed(() =>
  props.admin ? ["unirest", "irb", "bk"] : (props.adminTeams ?? []),
);
const manager = computed(() => managed.value.length > 0);
const personal = ref(false),
  team = ref(""),
  reportScope = ref(manager.value ? "all" : "");
const updatedAt = ref(Date.now());
function elapsed(start: number) {
  const minutes = Math.max(
    0,
    Math.floor((updatedAt.value / 1000 - start) / 60),
  );
  return minutes >= 60
    ? Math.floor(minutes / 60) + " ч " + (minutes % 60) + " мин"
    : minutes + " мин";
}
const rows = ref<RequestItem[]>([]),
  selected = ref<RequestItem>(),
  tab = ref("take"),
  choice = ref(""),
  text = ref(""),
  minutes = ref(15),
  busy = ref(false),
  error = ref(""),
  notice = ref("");
const period = ref(
    new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" }),
  ),
  month = ref(false);
const report = ref<{
  created: number;
  closed: number;
  wait: number | null;
  work: number | null;
  teams: Record<string, number>;
  performers: Record<string, number>;
  offices: Record<string, number>;
}>();
const tabs: Record<string, string> = {
  take: "Очередь",
  close: "В работе",
  mine: "Мои",
  stats: "Статистика",
  admin: "Управление",
};
function matches(r: RequestItem, id: string) {
  const canManage = r.actions.includes("drop");
  switch (id) {
    case "mine":
      return r.mine;
    case "take":
      return r.actions.includes("take");
    case "admin":
      return canManage;
    case "close":
      return (
        r.actions.includes("close") ||
        (canManage && (r.status === "in_work" || r.actions.includes("manual")))
      );
    default:
      return false;
  }
}
const working = computed(() => rows.value.filter((r) => matches(r, "close")));
const assigned = computed(() =>
  working.value.filter((r) => r.actions.includes("close")),
);
const teamWork = computed(() =>
  working.value.filter((r) => r.actions.includes("drop")),
);
const options = computed(() => {
  if (
    tab.value === "admin" ||
    (tab.value === "close" && manager.value && !personal.value)
  )
    return managed.value;
  return [
    ...new Set(
      rows.value.filter((r) => matches(r, tab.value)).map((r) => r.team),
    ),
  ];
});
const visible = computed(() => {
  const source =
    tab.value === "close" && manager.value
      ? personal.value
        ? assigned.value
        : teamWork.value
      : rows.value.filter((r) => matches(r, tab.value));
  return source.filter((r) => !team.value || r.team === team.value);
});
function count(id: string) {
  if (id === "close" && manager.value)
    return personal.value ? assigned.value.length : teamWork.value.length;
  return rows.value.filter((r) => matches(r, id)).length;
}
function resetFilter() {
  choice.value = "";
  selected.value = undefined;
  team.value = "";
}
async function load(id: string) {
  if (busy.value) return;
  if (tab.value !== id) resetFilter();
  tab.value = id;
  choice.value = "";
  error.value = "";
  report.value = undefined;
  busy.value = true;
  try {
    if (id === "stats") {
      const params = new URLSearchParams({
        period: period.value.slice(0, month.value ? 7 : 10),
        all_teams: String(!!reportScope.value),
      });
      if (reportScope.value && reportScope.value !== "all")
        params.set("team", reportScope.value);
      report.value = await api("/stats?" + params.toString());
    } else {
      rows.value = await api<RequestItem[]>("/help");
      updatedAt.value = Date.now();
      if (!options.value.includes(team.value)) team.value = "";
    }
  } catch (e) {
    rows.value = [];
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
function select(r: RequestItem, id: string) {
  minutes.value = 15;
  choice.value = id;
  selected.value = r;
  text.value = "";
  notice.value = "";
  error.value = "";
}
async function send() {
  if (!selected.value || busy.value) return;
  busy.value = true;
  try {
    const result = await api<{ delivered?: boolean }>(
      "/help/" + selected.value.number,
      {
        action: choice.value,
        created: selected.value.created,
        text: text.value,
        ...(choice.value === "manual" ? { minutes: minutes.value } : {}),
      },
    );
    notice.value =
      result.delivered === false
        ? "Сохранено, проверьте доставку уведомлений"
        : "Готово";
    busy.value = false;
    if (choice.value === "take") {
      personal.value = true;
      resetFilter();
      await load("close");
    } else await load(tab.value);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
const clock = window.setInterval(() => {
  updatedAt.value = Date.now();
}, 30000);
onBeforeUnmount(() => window.clearInterval(clock));
onMounted(() => load("take"));
</script>
<template>
  <h1>Помощь</h1>
  <div class="help-tabs">
    <template v-for="(label, id) in tabs" :key="id">
      <button
        v-if="id !== 'admin' || manager"
        :disabled="busy"
        :aria-pressed="tab === id"
        :class="{
          wide: id === 'stats' || id === 'admin',
          full: id === 'stats' && !manager,
        }"
        @click="load(id)"
      >
        {{ label }}<span v-if="id !== 'stats'">{{ count(id) }}</span>
      </button>
    </template>
  </div>
  <div v-if="tab === 'close' && manager" class="scope">
    <button
      :aria-pressed="!personal"
      @click="
        personal = false;
        resetFilter();
      "
    >
      {{ managed.length > 1 ? "Все команды" : "Вся команда" }} ·
      {{ teamWork.length }}
    </button>
    <button
      :aria-pressed="personal"
      @click="
        personal = true;
        resetFilter();
      "
    >
      Лично мои · {{ assigned.length }}
    </button>
  </div>
  <select
    v-if="tab !== 'stats' && options.length > 1"
    aria-label="Команда помощи"
    v-model="team"
    @change="choice = ''"
  >
    <option value="">Все команды</option>
    <option v-for="key in options" :key="key" :value="key">
      {{ key.toUpperCase() }}
    </option>
  </select>
  <p v-if="busy">Загрузка…</p>
  <p v-if="error" role="alert" class="error">{{ error }}</p>
  <p v-if="notice" class="notice">{{ notice }}</p>
  <template v-if="tab === 'stats'">
    <form class="panel" @submit.prevent="load('stats')">
      <label
        >Дата отчёта · МСК<input
          :disabled="busy"
          v-model="period"
          required
          type="date"
          @change="report = undefined"
      /></label>
      <label class="line"
        ><input
          :disabled="busy"
          v-model="month"
          type="checkbox"
          @change="report = undefined"
        />За весь месяц</label
      >
      <label v-if="manager"
        >Статистика
        <select
          v-model="reportScope"
          @change="report = undefined"
          :disabled="busy"
        >
          <option value="">Мои показатели</option>
          <option value="all">
            {{ admin ? "Все команды" : "Мои команды" }}
          </option>
          <option v-for="key in managed" :key="key" :value="key">
            {{ key.toUpperCase() }}
          </option>
        </select>
      </label>
      <button class="primary">Показать</button>
    </form>
    <section v-if="report" class="panel">
      <h2>
        {{
          reportScope === "all"
            ? "Команды"
            : reportScope.toUpperCase() || "Мои показатели"
        }}
      </h2>
      <p>Создано · {{ report.created }}</p>
      <p>Закрыто · {{ report.closed }}</p>
      <p>
        Медиана ожидания ·
        {{ report.wait === null ? "—" : Math.round(report.wait / 60) + " мин" }}
      </p>
      <p>
        Медиана решения ·
        {{ report.work === null ? "—" : Math.round(report.work / 60) + " мин" }}
      </p>
      <template
        v-for="(group, label) in {
          'По командам': report.teams,
          'По исполнителям': report.performers,
          'По объектам': report.offices,
        }"
        :key="label"
        ><h3 v-if="Object.keys(group).length">{{ label }}</h3>
        <div v-for="(count, name) in group" :key="name" class="between">
          {{ name }}<b>{{ count }}</b>
        </div></template
      >
    </section>
  </template>
  <template v-else>
    <p v-if="!busy && !error && !visible.length">Нет обращений</p>
    <section v-show="!busy" class="panel" v-for="r in visible" :key="r.number">
      <div class="between">
        <strong>№ {{ r.number }} · {{ r.team.toUpperCase() }}</strong
        ><small>{{ new Date(r.created * 1000).toLocaleString("ru-RU") }}</small>
      </div>
      <div v-if="r.started && r.status === 'in_work'" class="line">
        <span class="badge inprogress"
          >В работе · {{ elapsed(r.started) }}</span
        >
      </div>
      <p class="pre">{{ r.text }}</p>
      <small>{{ r.engineer }} → {{ r.performer || "Ожидает помощи" }}</small>
      <form v-if="selected === r && choice" @submit.prevent="send">
        <label v-if="choice === 'manual'"
          >Длительность, мин<input
            type="number"
            v-model="minutes"
            min="1"
            max="1440"
            required
        /></label>
        <label v-if="['manual', 'close'].includes(choice)"
          >Решение<textarea v-model="text" required maxlength="2000" />
        </label>
        <button class="primary" :disabled="busy">
          {{ names[choice] }} · подтвердить</button
        ><button type="button" @click="choice = ''">Отмена</button>
      </form>
      <template v-else
        ><button
          v-for="id in r.actions.filter(
            (key) => tab === 'admin' || key === tab,
          )"
          :key="id"
          @click="select(r, id)"
        >
          {{ names[id] }}
        </button></template
      >
    </section>
    <button @click="load(tab)">Обновить</button></template
  >
</template>

<style scoped>
.help-tabs {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 12px;
}
.help-tabs button,
.scope button {
  margin: 0;
  gap: 4px;
  padding: 8px 2px;
  font-size: clamp(12px, 3.55vw, 14px);
  grid-column: span 2;
  color: var(--muted);
}
.help-tabs button.wide {
  grid-column: span 3;
}
.help-tabs button.full {
  grid-column: span 6;
}
.help-tabs button[aria-pressed="true"] {
  color: var(--paper);
  background: var(--ink);
}
.help-tabs span {
  padding: 1px 5px;
  border-radius: 12px;
  background: var(--soft);
  color: var(--blue);
  font-size: 12px;
}
.scope {
  display: flex;
  padding: 4px;
  border-radius: 15px;
  background: var(--paper);
  margin: 12px 0;
}
.scope button[aria-pressed="true"] {
  background: var(--soft);
  color: var(--blue);
}
@media (max-width: 359px) {
  .help-tabs button:not(.wide) {
    flex-direction: column;
  }
}
</style>
