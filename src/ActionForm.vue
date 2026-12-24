<script setup lang="ts">
import { ref, reactive, watch, onBeforeUnmount } from "vue";
import { api, tg, names, type Profile, type Ticket } from "./api";
const props = defineProps<{
  ticket: Ticket;
  profile: Profile;
  action: string;
}>();
const emit = defineEmits<{ done: [text: string]; files: [] }>();
const t = props.ticket,
  a = props.action;
const text = ref(["avr", "resolve"].includes(a) ? t.report : ""),
  team = ref(t.teams[0]),
  code = ref("resolved");
const arrival = ref(t.arrival),
  departure = ref(t.departure),
  until = ref("");
const empty = () => ({
  hardwareTypeT: "",
  hardwareModelT: "",
  serialNumberF: "",
  basicFaultDiag: "",
});
const defect = reactive({
  preProblemDesc: "",
  diagResults: "",
  diagConclusion: "",
  hws: [empty()],
});
const dates = ["avr", "time", "resolve"].includes(a);
const busy = ref(false),
  error = ref(""),
  dirty = ref(false),
  attach = ref(false),
  review = ref(false);
let id = crypto.randomUUID();
onBeforeUnmount(() => tg?.disableClosingConfirmation?.());
watch([text, team, code, arrival, departure, until, defect, attach], () => {
  dirty.value = true;
  id = crypto.randomUUID();
  tg?.enableClosingConfirmation?.();
});
defineExpose({
  canLeave: () =>
    !busy.value && (!dirty.value || confirm("Выйти без сохранения?")),
});
async function submit() {
  if (busy.value) return;
  error.value = "";
  if (dates && arrival.value > departure.value) {
    error.value = "Прибытие позже убытия";
    return;
  }
  if (a === "resolve" && !review.value) {
    review.value = true;
    return;
  }
  busy.value = true;
  try {
    if (a === "help")
      await api("/help/" + t.number, {
        action: "create",
        text: text.value,
        team: team.value,
      });
    else
      await api("/tickets/" + t.number, {
        id,
        action: a,
        snapshot: t.snapshot,
        text: text.value,
        ...(dates
          ? { arrival: arrival.value, departure: departure.value }
          : {}),
        ...(a === "wait" ? { until: until.value } : {}),
        ...(a === "defect" ? { defect } : {}),
        ...(a === "resolve" ? { code: code.value } : {}),
      });
    dirty.value = false;
    tg?.disableClosingConfirmation?.();
    if (a === "resolve" && attach.value) emit("files");
    else
      emit(
        "done",
        ["avr", "defect"].includes(a)
          ? "Запрос принят. Готовый акт придёт в Telegram."
          : a === "resolve"
            ? "Решение передано клиенту."
            : "Готово",
      );
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <h1>{{ names[action] }}</h1>
  <form @submit.prevent="submit">
    <fieldset :disabled="busy">
      <section class="panel" v-if="review">
        <strong>{{ profile.codes[code] }}</strong>
        <p>
          {{ arrival.replace("T", " ") }} —
          {{ departure.replace("T", " ") }} МСК
        </p>
        <p class="pre">{{ text }}</p>
        <p>
          {{
            attach
              ? "После решения откроется загрузка документов"
              : "Без документов"
          }}
        </p>
        <button type="button" @click="review = false">Исправить</button>
      </section>
      <template v-else>
        <section v-if="dates" class="panel">
          <small>Московское время</small>
          <label
            >Прибытие<input type="datetime-local" required v-model="arrival"
          /></label>
          <label
            >Убытие<input type="datetime-local" required v-model="departure"
          /></label>
        </section>
        <label v-if="action === 'wait'"
          >Ожидание до · МСК<input
            type="datetime-local"
            required
            v-model="until"
        /></label>
        <label v-if="action === 'help'"
          >Команда<select v-model="team">
            <option v-for="name in ticket.teams" :key="name" :value="name">
              {{ name.toUpperCase() }}
            </option>
          </select></label
        >
        <label
          v-if="['comment', 'wait', 'avr', 'resolve', 'help'].includes(action)"
          >{{
            action === "comment"
              ? "Комментарий"
              : action === "wait"
                ? "Причина"
                : action === "help"
                  ? "В чём нужна помощь?"
                  : "Описание решения"
          }}
          <textarea
            required
            :maxlength="action === 'help' ? 2000 : 5000"
            rows="5"
            v-model="text"
          ></textarea>
        </label>
        <template v-if="action === 'resolve'"
          ><label
            >Код решения<select v-model="code">
              <option
                v-for="(label, key) in profile.codes"
                :key="key"
                :value="key"
              >
                {{ label }}
              </option>
            </select></label
          >
          <label class="line" v-if="ticket.actions.includes('avr')"
            ><input type="checkbox" v-model="attach" />Приложить акты после
            завершения</label
          ></template
        >
        <template v-if="action === 'defect'">
          <label
            >Описание неисправности<textarea
              required
              v-model="defect.preProblemDesc"
            />
          </label>
          <label
            >Результаты диагностики<textarea
              required
              v-model="defect.diagResults"
            />
          </label>
          <label
            >Заключение<textarea required v-model="defect.diagConclusion" />
          </label>
          <section class="panel" v-for="(item, i) in defect.hws" :key="i">
            <strong>Устройство {{ i + 1 }}</strong>
            <label>Тип<input required v-model="item.hardwareTypeT" /></label>
            <label
              >Модель<input required v-model="item.hardwareModelT"
            /></label>
            <label
              >Серийный номер<input required v-model="item.serialNumberF"
            /></label>
            <label
              >Неисправность<input required v-model="item.basicFaultDiag"
            /></label>
            <button
              type="button"
              v-if="defect.hws.length > 1"
              @click="defect.hws.splice(i, 1)"
            >
              Удалить
            </button>
          </section>
          <button type="button" @click="defect.hws.push(empty())">
            + Добавить устройство
          </button>
        </template>
      </template>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button class="primary">
        {{
          busy
            ? "Отправка…"
            : review
              ? "Подтвердить решение"
              : action === "resolve"
                ? "Проверить"
                : names[action]
        }}
      </button>
    </fieldset>
  </form>
</template>
