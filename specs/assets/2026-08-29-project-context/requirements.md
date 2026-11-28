# Verbatim requirement — Project Context Folder

Captured 2026-08-29 from the `/sdd` invocation. The user wrote in Ukrainian; this is the
faithful English rendering, with the original preserved below it. This file exists because
every downstream agent starts cold — the conversation that produced the spec is not
available to them.

Design transcription: [context.md](context.md).

---

## The ask, in English

**Feature name:** Project Context (folder).

- The user can find **all specifications and other `.md` documents in the project**.
- On the **Project Context page**, the user can attach those documents to **skills** or
  **agents**, through the corresponding tabs shown in the design.
- **Tokens are counted in place**, from the size of the markdown documents, so it is visible
  how many tokens each prompt will grow by.
- **When an agent starts**, the attached documents (a spec or similar) are **read from the
  project and appended to the prompt as text**.
- **Prompt Assembly must show a `project context — attached specs` entry**, openable to read
  the **full text that was added to the request**.

### Feature 1 — Project Context Folder (the scoping note that came with it)

> Project Context Folder makes it possible to attach markdown documents from the repository
> to agents and skills. We start with this feature because it is small and immediately shows
> whether a spec influences the reviewer's behaviour.

- **No automatic selection at first.** The user picks the relevant documents by hand. An
  automatic selector driven by the PR contents is a **separate feature**.
- **Reader.** The server recursively finds `.md` files under `specs/`, `docs/` and
  `insights/`. The search roots are **configurable**; the typical glob is
  `**/{specs,docs,insights}/**/*.md`.
- **Manual attachment.** Add a `Context` tab to the agent editor: a list with a checkbox,
  the path, the document type, search and preview. The skill needs the same section, titled
  `Project context to use`.
- **Metadata stores paths, not text.** Before a run, `run-executor` reads the selected files
  and appends them under `## Project context` as **untrusted data**, with delimiters and an
  injection guard.
- **Run transparency.** The trace shows `specs_read`, the list of documents and their size in
  tokens. Adding context requires **no separate LLM call**.
- **Verification.** Attach a document carrying the invariant *"module `api/` does not import
  `db/` directly"*, create a PR that violates it, and confirm the reviewer cites that
  specific document.

---

## Original text (Ukrainian, verbatim)

> Напиши нам специфікацію, виходячи з наступних реквайрментів. Фіча, яку ми будемо робити,
> називається Project Context. Зараз я тобі скину весь дизайн і всі реквайрменти. Треба
> використати skill spec для того, щоб написати повну специфікацію. Якщо щось незрозуміло —
> задавай питання. Значить, користувач у нас може знайти всі специфікації або інші MD
> документи в проекті. На сторінці Project Context користувач може додавати ці документи до
> скілів або агентів через відповідні вкладки, які ти бачиш на дизайні. Там же на місці мають
> рахуватися токени відповідно до розмірів цих MD документів, щоб ми розуміли, скільки токенів
> буде додано до кожного промту. Коли стартується агент, він має підключені ці документи
> (специфікація чи щось подібне) — вони мають братися з проекту і додаватися текстом у промт.
> Коли ми відкриваємо сторінку, щоб подивитися, що додано в Prompt Assembly, обов'язково має
> бути зазначено "project context attached specs", щоб їх можна було відкрити і прочитати
> повний текст, доданий до запиту.

> **Фіча 1: Project Context Folder**
>
> Project Context Folder дає змогу прикріпляти markdown-документи з репозиторію до агентів і
> скілів. Починаємо з цієї фічі, бо вона невелика й одразу показує, чи впливає спека на
> поведінку рев'юера.
>
> * Спочатку без автоматичного добору. Релевантні документи користувач вибирає вручну.
>   Автоматичний селектор за змістом PR винесіть в окрему фічу.
> * Reader. Сервер рекурсивно знаходить `.md` у `specs/`, `docs/` та `insights/`. Корені
>   пошуку задаються в конфігурації; типовий glob — `**/{specs,docs,insights}/**/*.md`.
> * Ручне прикріплення. У редакторі агента додайте вкладку `Context`: список із чекбоксом,
>   шляхом, типом документа, пошуком і preview. Для скіла потрібна така сама секція
>   `Project context to use`.
> * У метаданих зберігаємо шляхи, не текст. Перед прогоном `run-executor` читає вибрані файли
>   й додає їх у `## Project context` як недовірені дані, з delimiters та injection guard.
> * Прозорість прогону. Trace показує `specs_read`, перелік документів і їхній обсяг у
>   токенах. Додавання контексту не потребує окремого LLM-виклику.
> * Перевірка. Прикріпіть документ з інваріантом «модуль `api/` не імпортує `db/` напряму»,
>   створіть PR-порушник і перевірте, що рев'юер посилається на конкретний документ.
