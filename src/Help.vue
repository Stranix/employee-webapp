<script setup lang="ts">
import { ref, onMounted } from "vue";
import { api, names, type RequestItem } from "./api";
defineProps<{ admin: boolean }>();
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
  month = ref(false),
  all = ref(false);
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
function filtered() {
  return rows.value.filter((r) =>
    tab.value === "mine"
      ? r.mine
      : tab.value === "admin" || r.actions.includes(tab.value),
  );
}
async function load(id: string) {
  if (busy.value) return;
  tab.value = id;
  choice.value = "";
  error.value = "";
  report.value = undefined;
  busy.value = true;
  rows.value = [];
  try {
    if (id === "stats")
      report.value = await api(
        "/stats?period=" +
          period.value.slice(0, month.value ? 7 : 10) +
          "&all_teams=" +
          all.value,
      );
    else rows.value = await api("/help");
  } catch (e) {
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
    await load(choice.value === "take" ? "close" : tab.value);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
onMounted(() => load("take"));
</script>
<template>
  <h1>Помощь</h1>
  <div class="chips">
    <template v-for="(label, id) in tabs" :key="id"
      ><button
        v-if="id !== 'admin' || admin"
        :class="{ active: tab === id }"
        @click="load(id)"
      >
        {{ label }}
      </button></template
    >
  </div>
  <p v-if="busy">Загрузка…</p>
  <p v-if="error" role="alert" class="error">{{ error }}</p>
  <p v-if="notice" class="notice">{{ notice }}</p>
  <template v-if="tab === 'stats'">
    <form class="panel" @submit.prevent="load('stats')">
      <label
        >Дата отчёта · МСК<input
          v-model="period"
          required
          type="date"
          @change="report = undefined"
      /></label>
      <label class="line"
        ><input
          v-model="month"
          type="checkbox"
          @change="report = undefined"
        />За весь месяц</label
      >
      <label v-if="admin" class="line"
        ><input v-model="all" type="checkbox" @change="report = undefined" />Все
        команды</label
      >
      <button class="primary">Показать</button>
    </form>
    <section v-if="report" class="panel">
      <h2>{{ all ? "Команды" : "Мои показатели" }}</h2>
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
    <p v-if="!busy && !error && !filtered().length">Нет обращений</p>
    <section class="panel" v-for="r in filtered()" :key="r.number">
      <div class="between">
        <strong>№ {{ r.number }} · {{ r.team }}</strong
        ><small>{{ new Date(r.created * 1000).toLocaleString("ru-RU") }}</small>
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
