// A small, guided playground for an hour of code: six steps over a limited set of Scheme blocks (hour-of-code-activities.ts).
import { EditorView } from "@codemirror/view";
import { schemeParser } from "@bootstrapworld/cmb6-scheme";
import { createBlockEditor, EditorInternals } from "../src/editor/lezer-view";
import {
  ACTIVITIES,
  checkActivity,
  hourOfCodeTable,
} from "./hour-of-code-activities";

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

let ed: EditorInternals | null = null;
let step = 0;
/** the work of each step, kept when the person goes back and forth */
const programs = ACTIVITIES.map((a) => a.starter);

function clearFeedback(): void {
  const feedback = $("feedback");
  feedback.textContent = "";
  feedback.className = "";
}

function say(words: string, ok: boolean): void {
  const feedback = $("feedback");
  feedback.textContent = words;
  feedback.className = ok ? "ok" : "problem";
}

function drawToolbar(): void {
  const bar = $("templates");
  bar.textContent = "";
  if (!ed) return;
  for (const t of ed.templates()) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = t.name;
    b.dataset.template = t.name;
    b.className = "template";
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("pointerdown", (e) => ed!.beginTemplateDrag(e, t.name));
    b.addEventListener("click", () =>
      ed!.insertTemplate(
        t.name,
        (ed!.mode === "blocks" ? ed!.focusedNode() : null) ?? ed!.lastFocused()
      )
    );
    bar.appendChild(b);
  }
}

function showStep(index: number): void {
  if (ed) programs[step] = ed.view.state.doc.toString();
  step = Math.max(0, Math.min(ACTIVITIES.length - 1, index));
  const activity = ACTIVITIES[step];
  ed?.destroy();
  $("editor").textContent = "";
  ed = createBlockEditor($("editor"), programs[step], {
    parser: schemeParser as never,
    table: hourOfCodeTable,
    extensions: [
      EditorView.updateListener.of((u) => {
        if (u.docChanged) clearFeedback();
      }),
    ],
    focusToolbar: () =>
      ($("templates").querySelector("button") as HTMLElement | null)?.focus(),
  });
  ed.setMode("blocks");
  clearFeedback();
  $("stepTitle").textContent = activity.title;
  $("prompt").textContent = activity.prompt;
  $("hint").textContent = activity.hint;
  $("hint").hidden = true;
  $("hintButton").textContent = "Show a hint";
  $("progress").textContent = `Step ${step + 1} of ${ACTIVITIES.length}`;
  $("previous").toggleAttribute("disabled", step === 0);
  $("next").toggleAttribute("disabled", step === ACTIVITIES.length - 1);
  for (const [i, b] of [
    ...$("steps").querySelectorAll<HTMLButtonElement>("button"),
  ].entries()) {
    b.setAttribute("aria-current", i === step ? "step" : "false");
  }
  drawToolbar();
}

function check(): void {
  if (!ed) return;
  const result = checkActivity(ACTIVITIES[step], ed.view.state.doc.toString());
  if (result.ok)
    say(
      step === ACTIVITIES.length - 1
        ? "That is the last step. You did it."
        : "That works. Move on to the next step.",
      true
    );
  else say(result.problems.join(" "), false);
}

function buildSteps(): void {
  const list = $("steps");
  ACTIVITIES.forEach((activity, i) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = activity.title;
    b.addEventListener("click", () => showStep(i));
    li.appendChild(b);
    list.appendChild(li);
  });
}

$("previous").addEventListener("click", () => showStep(step - 1));
$("next").addEventListener("click", () => showStep(step + 1));
$("check").addEventListener("click", check);
$("hintButton").addEventListener("click", () => {
  const hint = $("hint");
  hint.hidden = !hint.hidden;
  $("hintButton").textContent = hint.hidden ? "Show a hint" : "Hide the hint";
});

buildSteps();
showStep(0);
(window as unknown as { hoc: unknown }).hoc = {
  activities: ACTIVITIES,
  get editor() {
    return ed;
  },
  get step() {
    return step;
  },
  showStep,
  check,
};
