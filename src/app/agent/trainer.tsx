import { useRef, useState } from "react";
import { Skill, train, validate } from "./learn";
import { Download, Upload, Trash2, GraduationCap } from "lucide-react";
const actions = {
  reply: "Відповісти текстом",
  note: "Зберегти нотатку",
  task: "Додати завдання",
  list: "Показати записи",
};
export default function Trainer({
  skills,
  seed,
  save,
}: {
  skills: Skill[];
  seed: string;
  save: (s: Skill[]) => void;
}) {
  const [samples, setSamples] = useState(seed),
    [action, choose] = useState<Skill["action"]>("reply"),
    [text, type] = useState(""),
    [editing, edit] = useState(-1),
    [msg, notify] = useState("");
  const file = useRef<HTMLInputElement>(null),
    top = useRef<HTMLTextAreaElement>(null);
  function reset(i = -1) {
    edit(i);
    setSamples(skills[i]?.examples.join("\n") || "");
    choose(skills[i]?.action || "reply");
    type(skills[i]?.text || "");
    notify("");
    top.current?.focus();
  }
  function commit(list: Skill[]) {
    try {
      const clean = validate(list);
      save(clean);
      reset();
      notify("Модель оновлено. Перевірте команду в чаті.");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  return (
    <>
      <p>
        Навичок: {skills.length} · Прикладів:{" "}
        {skills.reduce((n, s) => n + s.examples.length, 0)}. Модель навчається
        лише на ваших фразах і вибирає одну із заданих дій.
      </p>
      <label>
        {editing < 0 ? "Нова навичка" : "Редагування навички"} · одна фраза на
        рядок
        <textarea
          ref={top}
          rows={3}
          placeholder={
            "Які плани на сьогодні?\nПокажи мій план\nЩо я запланував?"
          }
          value={samples}
          onChange={(e) => setSamples(e.target.value)}
        />
      </label>
      <label>
        Дія
        <select
          value={action}
          onChange={(e) => choose(e.target.value as Skill["action"])}
        >
          {Object.entries(actions).map(([key, value]) => (
            <option value={key} key={key}>
              {value}
            </option>
          ))}
        </select>
      </label>
      {action !== "list" && (
        <label>
          {action === "reply"
            ? "Відповідь агента"
            : "Текст запису за замовчуванням"}
          <textarea
            rows={2}
            value={text}
            onChange={(e) => type(e.target.value)}
            maxLength={1000}
            placeholder={
              action === "reply"
                ? "Сьогодні почни з найважливішого"
                : "Або додайте текст після двокрапки в чаті"
            }
          />
        </label>
      )}
      <button
        className="primary done"
        onClick={() => {
          const list = [...skills];
          list[editing < 0 ? list.length : editing] = {
            examples: samples.split("\n").filter((x) => x.trim()),
            action,
            text: action === "list" ? "" : text,
          };
          commit(list);
        }}
      >
        <GraduationCap />
        Навчити модель
      </button>
      {editing >= 0 && (
        <button onClick={() => reset()}>Скасувати редагування</button>
      )}
      <p role="status">{msg}</p>
      {skills.map((s, i) => (
        <div className="row entry" key={i}>
          <button title="Редагувати" onClick={() => reset(i)}>
            <span>
              {s.examples[0]} · {actions[s.action]}
            </span>
          </button>
          <button
            title="Видалити навичку"
            onClick={() => {
              if (confirm("Видалити навичку та її приклади?"))
                commit(skills.filter((_, j) => j !== i));
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      <div className="row">
        <button
          onClick={() => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(
              new Blob(
                [
                  JSON.stringify({
                    format: "lumo-v1",
                    skills,
                    weights: train(skills),
                  }),
                ],
                { type: "application/json" },
              ),
            );
            a.download = "lumo-model.json";
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          }}
        >
          <Download />
          Експорт
        </button>
        <button onClick={() => file.current?.click()}>
          <Upload />
          Імпорт
        </button>
      </div>
      <input
        hidden
        type="file"
        ref={file}
        accept=".json"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            if (f.size > 30000000) throw Error();
            const raw = JSON.parse(await f.text());
            if (raw.format !== "lumo-v1") throw Error();
            const next = validate(raw.skills);
            if (
              !skills.length ||
              confirm("Замінити поточні навички навичками з файлу?")
            )
              commit(next);
          } catch {
            notify("Не вдалося прочитати модель Lumo.");
          }
        }}
      />
    </>
  );
}
