<script setup lang="ts">
import { ref, onBeforeUnmount, onMounted, watch } from "vue";
import { api, tg, type Ticket, type Batch } from "./api";
const props = defineProps<{ ticket: Ticket }>();
const previous = ref<Batch[]>([]);
const mode = ref("file"),
  act = ref(""),
  busy = ref(false),
  error = ref(""),
  progress = ref<number[]>([]);
const batch = ref<Batch>(),
  files = ref<{ kind: string; file: File; url: string }[]>([]);
const categories: Record<string, string> = {
  file: "Вложения",
  signed: "Подписанный АВР",
  act: "Другие акты",
  defect: "Подписанный акт неисправности",
};
const statuses: Record<string, string> = {
  pending: "В очереди",
  uploading: "Загрузка",
  failed: "Ошибка",
  unknown: "Проверьте в ITSM",
  uploaded: "Загружен",
};
let id: string = crypto.randomUUID(),
  timer: number | undefined,
  disposed = false;
onMounted(async () => {
  try {
    previous.value = await api<Batch[]>(
      "/uploads?number=" + props.ticket.number,
    );
  } catch {
    error.value =
      "Не удалось проверить предыдущие пакеты. Перед повтором сверьтесь с ITSM.";
  }
});
watch(act, () => {
  id = crypto.randomUUID();
});
function restore(b: Batch) {
  id = b.id;
  show(b);
}
function add(e: Event, kind: string) {
  const input = e.target as HTMLInputElement;
  error.value = "";
  for (const file of Array.from(input.files || [])) {
    if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type)) {
      error.value = "Выберите файл JPG, PNG или PDF";
      continue;
    }
    if (
      file.size > 10 * 1024 ** 2 ||
      files.value.length >= 10 ||
      files.value.reduce((n, f) => n + f.file.size, 0) + file.size >
        30 * 1024 ** 2
    ) {
      error.value = "Превышен лимит размера или количества файлов";
      break;
    }
    if (
      ["signed", "defect"].includes(kind) &&
      files.value.some((f) => f.kind === kind)
    ) {
      error.value = "Удалите предыдущую копию";
      break;
    }
    files.value.push({ file, kind, url: URL.createObjectURL(file) });
    id = crypto.randomUUID();
    tg?.enableClosingConfirmation?.();
  }
  input.value = "";
}
function remove(i: number) {
  URL.revokeObjectURL(files.value[i].url);
  files.value.splice(i, 1);
  id = crypto.randomUUID();
  progress.value = [];
  error.value = "";
}
onBeforeUnmount(() => {
  disposed = true;
  clearTimeout(timer);
  files.value.forEach((f) => URL.revokeObjectURL(f.url));
  tg?.disableClosingConfirmation?.();
});
defineExpose({
  canLeave: () =>
    !busy.value &&
    (!!batch.value ||
      !files.value.length ||
      confirm("Выйти до отправки документов?")),
});
function show(b: Batch) {
  if (disposed) return;
  batch.value = b;
  tg?.disableClosingConfirmation?.();
  if (!b.done) timer = window.setTimeout(() => refresh(), 3000);
}
async function refresh(retry = false) {
  if (retry) busy.value = true;
  error.value = "";
  try {
    show(
      await api<Batch>(
        "/uploads/" + id + (retry ? "/retry" : ""),
        retry ? {} : undefined,
      ),
    );
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
async function submit(number: number) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    if (files.value.length === 1) {
      const body = new FormData();
      body.append("number", String(number));
      body.append("id", id);
      if (mode.value === "defect") body.append("act_uuid", act.value);
      body.append("kinds", files.value[0].kind);
      body.append("files", files.value[0].file);
      show(await api<Batch>("/uploads", body, (p) => (progress.value[0] = p)));
    } else {
      const path = "/uploads/parts/" + id;
      const received = await api<number[]>(path + "?number=" + number);
      progress.value = files.value.map((_, i) =>
        received.includes(i) ? 100 : 0,
      );
      for (const [i, f] of files.value.entries()) {
        if (received.includes(i)) continue;
        const body = new FormData();
        body.append("file", f.file);
        await api(
          path + "/" + i + "?number=" + number + "&kind=" + f.kind,
          body,
          (p) => (progress.value[i] = p),
        );
      }
      show(
        await api<Batch>("/uploads/" + id + "/confirm", {
          number,
          count: files.value.length,
        }),
      );
    }
  } catch (e) {
    try {
      show(await api<Batch>("/uploads/" + id));
    } catch {
      error.value = (e as Error).message;
    }
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <h1>Документы</h1>
  <details v-if="!batch && !files.length && previous.length" class="panel">
    <summary>Последние пакеты · {{ previous.length }}</summary>
    <button v-for="b in previous" :key="b.id" @click="restore(b)">
      {{ b.files[0]?.name }} · {{ b.done ? "Результат" : "В обработке" }}
    </button>
  </details>
  <template v-if="batch">
    <p class="notice">
      {{
        batch.delivery === "failed"
          ? "Не удалось доставить уведомления. Проверьте результаты ниже."
          : "Пакет принят. Окно можно закрыть. Отчёт придёт в Telegram."
      }}
    </p>
    <section class="panel" v-for="(f, i) in batch.files" :key="i">
      {{ f.name }}<br /><strong>{{ statuses[f.status] }}</strong>
    </section>
    <button
      v-if="batch.done && batch.files.some((f) => f.status === 'failed')"
      :disabled="busy"
      @click="refresh(true)"
    >
      Повторить только ошибки
    </button>
    <button v-if="error" @click="refresh()">Проверить статус</button></template
  >
  <form v-else @submit.prevent="submit(ticket.number)">
    <fieldset :disabled="busy">
      <label
        >Вид загрузки<select v-model="mode" :disabled="!!files.length">
          <option value="file">Обычные вложения</option>
          <option value="signed">Комплект с подписанным АВР</option>
          <option value="act">Другие акты</option>
          <option v-if="ticket.defects.length" value="defect">
            Подписанный акт неисправности
          </option>
        </select></label
      >
      <label v-if="mode === 'defect'"
        >Акт<select required v-model="act">
          <option value="">Выберите акт</option>
          <option v-for="d in ticket.defects" :key="d.id" :value="d.id">
            {{ d.title }}
          </option>
        </select></label
      >
      <small>JPG, PNG, PDF · до 10 файлов по 10 МиБ, до 30 МиБ всего</small>
      <section
        class="panel"
        v-for="kind in mode === 'signed' ? ['signed', 'act', 'file'] : [mode]"
        :key="kind"
      >
        <strong>{{ categories[kind] }}</strong>
        <div class="between">
          <label class="picker"
            >Выбрать<input
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              :multiple="['act', 'file'].includes(kind)"
              @change="add($event, kind)"
          /></label>
          <label class="picker"
            >Камера<input
              type="file"
              accept="image/jpeg,image/png"
              capture="environment"
              @change="add($event, kind)"
          /></label>
        </div>
        <template v-for="(f, i) in files" :key="f.url"
          ><div v-if="f.kind === kind" class="line">
            <img
              v-if="f.file.type.startsWith('image/')"
              :src="f.url"
              width="50"
              alt="Фото"
            /><a :href="f.url" target="_blank" rel="noopener">{{
              f.file.name
            }}</a>
            <small v-if="busy">{{ progress[i] || 0 }}%</small>
            <button
              type="button"
              class="bare right"
              @click="remove(i)"
              aria-label="Удалить"
            >
              ×
            </button>
          </div></template
        >
      </section>
      <p v-if="busy">Не закрывайте окно до подтверждения приёма пакета.</p>
      <button class="primary" :disabled="!files.some((f) => f.kind === mode)">
        Загрузить документы
      </button>
    </fieldset>
  </form>
  <p v-if="error" role="alert" class="error">{{ error }}</p>
</template>
