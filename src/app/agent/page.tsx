"use client";
import "./globals.css";
import { useState, useEffect, useRef, useMemo } from "react";
import Trainer from "./trainer";
import { Skill, train, predict } from "./learn";
import {
  GraduationCap,
  ArrowUp,
  ChevronDown,
  Cpu,
  History,
  ListChecks,
  LockKeyhole,
  NotebookPen,
  Plus,
  Settings2,
  Sparkles,
  Trash2,
  X,
  FolderOpen,
  MessageSquare,
} from "lucide-react";

type Msg = { role: "assistant" | "user"; content: string };
type Chat = { id: number; messages: Msg[] };
type Item = { id: number; text: string; task: boolean; done: boolean };
const initial = {
  name: "Лумо",
  skills: [] as Skill[],
  chats: [] as Chat[],
  items: [] as Item[],
};
const modalNames = {
  history: "Історія чатів",
  settings: "Налаштування",
  models: "Навчання агента",
  items: "Мої записи",
};
export default function Home() {
  const [data, set] = useState(initial),
    [ready, load] = useState(false),
    [id, select] = useState(0),
    [input, type] = useState(""),
    [seed, seedWith] = useState("");
  const [modal, open] = useState<keyof typeof modalNames | null>(null),
    [error, warn] = useState("");
  const field = useRef<HTMLTextAreaElement>(null),
    bottom = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const messages = data.chats.find((c) => c.id === id)?.messages;
  const name = data.name.trim() || "Лумо";
  function patch(p: Partial<typeof data>) {
    set((d) => ({ ...d, ...p }));
  }
  const weights = useMemo(() => train(data.skills), [data.skills]);
  function teach(q = "") {
    seedWith(q.split(":")[0].slice(0, 120));
    open("models");
  }
  useEffect(() => {
    try {
      set({ ...initial, ...JSON.parse(localStorage.lumo || "{}") });
    } catch {}
    load(true);
  }, []);
  useEffect(() => {
    if (ready)
      try {
        localStorage.lumo = JSON.stringify(data);
      } catch {
        warn("Не вдалося зберегти дані. Перевірте вільне місце у браузері.");
      }
  }, [ready, data]);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);
  function change(chat = 0) {
    select(chat);
    open(null);
    type("");

    warn("");
    setTimeout(() => field.current?.focus(), 30);
  }
  function prepare(s: string) {
    type(s);
    field.current?.focus();
  }
  function send(text = input) {
    const q = text.trim();
    if (!q) return;
    const [phrase, ...rest] = q.split(":");
    const payload = rest.join(":").trim();
    const skill = predict(phrase, data.skills, weights);
    let response =
      "Я ще не розпізнаю цю команду. Покажіть мені кілька прикладів і виберіть дію.";
    const cid = id || Date.now();
    let items = data.items;
    if (skill?.action === "reply") response = skill.text;
    else if (skill?.action === "list")
      response = items.length
        ? items
            .map((i) => (i.task ? (i.done ? "✓ " : "□ ") : "• ") + i.text)
            .join("\n")
        : "Записів ще немає.";
    else if (skill || /^(нотатка|завдання)$/i.test(phrase.trim())) {
      const task = skill
        ? skill.action === "task"
        : phrase.trim().toLowerCase() === "завдання";
      const value = payload || skill?.text;
      if (value) {
        items = [{ task, text: value, done: false, id: Date.now() }, ...items];
        response = task
          ? "Завдання додано до «Моїх записів»."
          : "Нотатку збережено в «Моїх записах».";
      } else
        response = `Додайте текст після двокрапки. Наприклад: ${phrase}: купити каву`;
    } else if (q === "Що ти вмієш?")
      response =
        "Мої вивчені навички: " +
        (data.skills.map((s) => s.examples[0]).join(", ") || "поки немає") +
        ". Вбудовані команди: «Завдання: купити каву», «Нотатка: ідея». Я розпізнаю схожі фрази, а не генерую нові відповіді.";
    const history: Msg[] = [
      ...(messages || []),
      { role: "user", content: q },
      { role: "assistant", content: response },
    ];
    patch({
      items,
      chats: [
        { id: cid, messages: history },
        ...data.chats.filter((c) => c.id !== cid),
      ],
    });
    select(cid);
    type("");
    warn("");
  }
  return (
    <>
      <div className="sky">
        <svg viewBox="0 0 1440 240" preserveAspectRatio="none">
          {Array.from({ length: 27 }, (_, i) => (
            <path
              key={i}
              d={`M-10 ${35 + i * 6} C320 ${280 - i * 3} 440 ${100 + i * 8} 775 ${193 + i * 3} S1180 ${50 + i * 8} 1460 ${20 + i * 5}`}
            />
          ))}
        </svg>
      </div>
      <header>
        <button className="brand" onClick={() => change()}>
          <svg width="35" height="36" viewBox="0 0 36 36">
            <path
              fill="#4968ff"
              d="M18 0Q21 15 36 18Q21 21 18 36Q15 21 0 18Q15 15 18 0"
            />
            <path
              fill="#9274ff"
              d="M30 0Q31 5 36 6Q31 7 30 12Q29 7 24 6Q29 5 30 0"
            />
          </svg>
          Lumo
        </button>
        <span className="badge">
          <i />
          Локально
        </span>
        <nav>
          <button title="Історія" onClick={() => open("history")}>
            <History />
            <span>Історія</span>
          </button>
          <button title="Налаштування" onClick={() => open("settings")}>
            <Settings2 />
            <span>Налаштування</span>
          </button>
          <button
            className="primary"
            title="Новий чат"
            onClick={() => change()}
          >
            <Plus />
            Новий чат
          </button>
        </nav>
      </header>
      <main className={messages ? "started" : ""}>
        {!messages ? (
          <section>
            <div className="bot">
              <img src="/head.webp" alt="" />
              <em>✦</em>
              <em>✦</em>
              <em>✦</em>
            </div>
            <h1>
              Привіт, я <strong>{name}!</strong>
            </h1>
            <p>
              {data.skills.length
                ? "Яку команду виконаємо сьогодні?"
                : "Навчіть мене першої команди"}
            </p>
          </section>
        ) : (
          <article>
            {messages.map((m, i) => (
              <div key={i} className={m.role}>
                {m.role === "assistant" ? (
                  <>
                    <img src="/head.webp" alt={name} />
                    <div>
                      <p style={{ whiteSpace: "pre-wrap" }}>{m.content}</p>
                      <button
                        className="link"
                        onClick={() => teach(messages[i - 1]?.content)}
                      >
                        Навчити на цій фразі
                      </button>
                    </div>
                  </>
                ) : (
                  m.content
                )}
              </div>
            ))}
            <div ref={bottom} />
          </article>
        )}
        <div className="composer">
          <textarea
            ref={field}
            value={input}
            maxLength={4000}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Напишіть повідомлення..."
            aria-label="Повідомлення"
          />
          <div className="tools">
            <button className="primary training" onClick={() => teach(input)}>
              <GraduationCap />
              Навчити агента
            </button>
            <button
              className="model"
              title="Мої навички"
              onClick={() => teach()}
            >
              <Cpu />
              <span>Навички: {data.skills.length}</span>
              <ChevronDown />
            </button>
            <button
              className="send"
              title="Надіслати"
              onClick={() => (input.trim() ? send() : field.current?.focus())}
            >
              <ArrowUp />
            </button>
          </div>
        </div>
        {error && <small>{error}</small>}
        <div className="chips">
          <button onClick={() => prepare("Нотатка: ")}>
            <NotebookPen />
            Створити нотатку
          </button>
          <button onClick={() => prepare("Завдання: ")}>
            <ListChecks />
            Додати завдання
          </button>
          <button onClick={() => open("items")}>
            <FolderOpen />
            Мої записи
          </button>
          <button onClick={() => send("Що ти вмієш?")}>
            <Sparkles />
            Що ти вмієш?
          </button>
        </div>
      </main>
      <footer>
        <LockKeyhole size={14} />
        Навчання та історія — лише в цьому браузері
      </footer>
      <dialog
        ref={dialog}
        onCancel={() => open(null)}
        onClick={(e) => {
          if (e.target === dialog.current) open(null);
        }}
      >
        <div className="panel">
          <div className="row">
            <h2>{modal && modalNames[modal]}</h2>
            <button onClick={() => open(null)} title="Закрити">
              <X />
            </button>
          </div>
          {modal === "settings" && (
            <>
              <label>
                Ім’я агента
                <input
                  value={data.name}
                  maxLength={24}
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </label>
              <button className="choice" onClick={() => teach()}>
                Навички та експорт моделі <GraduationCap />
              </button>
            </>
          )}
          {modal === "models" && (
            <Trainer
              skills={data.skills}
              seed={seed}
              save={(skills) => patch({ skills })}
            />
          )}
          {modal === "history" &&
            (!data.chats.length ? (
              <p>Тут з’являться ваші розмови.</p>
            ) : (
              data.chats.map((c) => (
                <div className="row entry" key={c.id}>
                  <button onClick={() => change(c.id)}>
                    <MessageSquare />
                    <span>{c.messages[0].content}</span>
                  </button>
                  <button
                    title="Видалити чат"
                    onClick={() => {
                      patch({ chats: data.chats.filter((v) => v.id !== c.id) });
                      if (c.id === id) select(0);
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))
            ))}
          {modal === "items" &&
            (!data.items.length ? (
              <p>
                Поки що записів немає. Щоб додати запис, почніть повідомлення з
                «Нотатка:» або «Завдання:».
              </p>
            ) : (
              data.items.map((v) => (
                <div className="row entry" key={v.id}>
                  {v.task ? (
                    <input
                      type="checkbox"
                      checked={v.done}
                      aria-label="Виконано"
                      onChange={() =>
                        patch({
                          items: data.items.map((i) =>
                            i === v ? { ...i, done: !i.done } : i,
                          ),
                        })
                      }
                    />
                  ) : (
                    <NotebookPen />
                  )}
                  <span
                    style={{ textDecoration: v.done ? "line-through" : "" }}
                  >
                    {v.text}
                  </span>
                  <button
                    title="Видалити запис"
                    onClick={() =>
                      patch({ items: data.items.filter((i) => i !== v) })
                    }
                  >
                    <Trash2 />
                  </button>
                </div>
              ))
            ))}
          <button className="primary done" onClick={() => open(null)}>
            Готово
          </button>
        </div>
      </dialog>
    </>
  );
}
