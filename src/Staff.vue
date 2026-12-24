<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ChevronRight, RefreshCw, Search } from "lucide-vue-next";
import { api } from "./api";

const props = defineProps<{ rolesEnabled: boolean }>();
interface Member {
  tg: number;
  name: string;
  uuid: string;
  pilot: boolean;
  admin: boolean;
  teams: string[];
  admin_teams?: string[];
  revision: number;
}
const teams = ["unirest", "irb", "bk"];
const rows = ref<Member[]>([]),
  draft = ref<Member>(),
  mode = ref(""),
  query = ref(""),
  filter = ref("");
const busy = ref(false),
  error = ref(""),
  notice = ref("");
const filters = [
  ["", "Все"],
  ["pilot", "Пилот"],
  ["none", "Без команды"],
  ...teams.map((t) => [t, t.toUpperCase()]),
];
function matches(m: Member, key: string) {
  if (!key) return true;
  if (key === "none") return !m.teams.length;
  if (key === "pilot") return m.pilot || m.admin;
  return m.teams.includes(key);
}
const visible = computed(() =>
  rows.value.filter(
    (m) =>
      matches(m, filter.value) &&
      (m.name + " " + m.tg)
        .toLowerCase()
        .includes(query.value.trim().toLowerCase()),
  ),
);
async function refresh() {
  busy.value = true;
  error.value = notice.value = "";
  draft.value = undefined;
  rows.value = [];
  try {
    const result = await api<{ members: Member[]; mode: string }>("/staff");
    rows.value = result.members;
    mode.value = result.mode;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
function select(m: Member) {
  draft.value = {
    ...m,
    teams: [...m.teams],
    admin_teams: [...(m.admin_teams || [])],
  };
  error.value = notice.value = "";
  window.scrollTo(0, 0);
}
function role(m: Member, team: string) {
  if (m.admin_teams?.includes(team)) return "admin";
  return m.teams.includes(team) ? "member" : "none";
}
function setRole(team: string, event: Event) {
  const m = draft.value;
  if (!m) return;
  const value = (event.target as HTMLSelectElement).value;
  m.teams = teams.filter((t) =>
    t === team ? value !== "none" : m.teams.includes(t),
  );
  m.admin_teams = teams.filter((t) =>
    t === team ? value === "admin" : m.admin_teams?.includes(t),
  );
}
function membership(m: Member) {
  return (
    m.teams
      .map(
        (t) => t.toUpperCase() + (m.admin_teams?.includes(t) ? " (админ)" : ""),
      )
      .join(" · ") || "Без команды"
  );
}
function close() {
  if (busy.value) return true;
  if (!draft.value) return false;
  draft.value = undefined;
  error.value = "";
  return true;
}
defineExpose({ close });
async function save() {
  if (busy.value || !draft.value) return;
  busy.value = true;
  error.value = "";
  const { tg, uuid, revision, pilot, teams } = draft.value;
  try {
    const updated = await api<Member>("/staff/" + tg, {
      uuid,
      revision,
      pilot,
      teams,
      ...(props.rolesEnabled ? { admin_teams: draft.value.admin_teams } : {}),
    });
    rows.value = rows.value.map((m) => (m.tg === tg ? updated : m));
    draft.value = undefined;
    notice.value = "Сохранено · " + updated.name;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
onMounted(refresh);
</script>
<template>
  <div class="between">
    <h1>Сотрудники · {{ rows.length }}</h1>
    <button
      class="bare"
      aria-label="Обновить список"
      :disabled="busy"
      @click="refresh"
    >
      <RefreshCw />
    </button>
  </div>
  <p role="alert" v-if="error" class="error">{{ error }}</p>
  <p role="status" v-if="notice" class="notice">{{ notice }}</p>
  <form v-if="draft" @submit.prevent="save">
    <section class="panel">
      <h2>{{ draft.name }}</h2>
      <small>Telegram ID · {{ draft.tg }}</small>
      <p v-if="draft.admin">Администратор · доступ предоставлен по роли</p>
      <p v-else-if="mode === 'all'">
        Вход открыт всем сотрудникам с профилем ITSM.
      </p>
      <label v-else class="choice"
        >Участник пилота<input
          type="checkbox"
          v-model="draft.pilot"
          :disabled="busy"
      /></label>
    </section>
    <h2>Команды помощи</h2>
    <section class="panel">
      <template v-if="!draft.admin">
        <label v-for="team in teams" :key="team" class="choice">
          {{ team.toUpperCase() }}
          <select
            :aria-label="team.toUpperCase()"
            :value="role(draft, team)"
            :disabled="busy"
            @change="setRole(team, $event)"
          >
            <option value="none">Нет доступа</option>
            <option value="member">Сотрудник</option>
            <option v-if="rolesEnabled" value="admin">Администратор</option>
          </select>
        </label>
      </template>
      <small>{{
        draft.admin
          ? "Администратор видит все очереди."
          : "Сотрудник видит очередь. Администратор команды также управляет запросами и видит статистику своей команды."
      }}</small>
    </section>
    <button class="primary" :disabled="busy">
      {{ busy ? "Сохранение…" : "Сохранить" }}
    </button>
    <button type="button" :disabled="busy" @click="close">Отмена</button>
  </form>
  <template v-else>
    <div class="search">
      <Search /><input
        v-model="query"
        type="search"
        placeholder="ФИО или Telegram ID"
      />
    </div>
    <div class="chips">
      <button
        v-for="[key, label] in filters"
        :key="key"
        v-show="key !== 'pilot' || mode === 'pilot'"
        :class="{ active: filter === key }"
        @click="filter = key"
      >
        {{ label }} · {{ rows.filter((m) => matches(m, key)).length }}
      </button>
    </div>
    <small v-if="mode">{{
      mode === "pilot"
        ? "Пилот · вход по списку"
        : "Вход открыт всем сотрудникам с профилем ITSM"
    }}</small>
    <section v-if="visible.length" class="panel rows">
      <button
        v-for="m in visible"
        :key="m.tg"
        class="person"
        @click="select(m)"
      >
        <span
          >{{ m.name }}<small>{{ membership(m) }} · {{ m.tg }}</small></span
        >
        <span class="tag" v-if="m.admin || (mode === 'pilot' && m.pilot)">{{
          m.admin ? "Админ" : "Пилот"
        }}</span><ChevronRight />
      </button>
    </section>
    <p v-else class="notice">{{ busy ? "Загрузка…" : "Нет совпадений" }}</p>
    <small
      >Новый сотрудник появится после команды /app или открытия заявки по номеру
      в личном чате с ботом.</small
    >
  </template>
</template>
<style scoped>
.choice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 50px;
  border-top: 1px solid var(--line);
  margin: 8px 0;
}
.choice select {
  width: 68%;
  margin: 0;
}
.choice input {
  width: 22px;
  height: 22px;
  min-height: 0;
  accent-color: var(--blue);
}
.person {
  text-align: left;
  color: var(--ink);
}
.person small {
  display: block;
  font-weight: 400;
  margin-top: 3px;
}
.person span:first-child {
  flex: 1;
}
.tag {
  font-size: 11px;
  padding: 4px 8px;
  background: var(--soft);
  color: var(--blue);
  border-radius: 20px;
}
</style>
