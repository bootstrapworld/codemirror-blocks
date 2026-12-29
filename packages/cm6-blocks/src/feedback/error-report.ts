/**
 * The error notice's report, and the watcher of uncaught errors. The old editor (`ui/ErrorNotice.tsx`, `ui/bugReport.ts`) listened for
 * `error` and `unhandledrejection` on the window, counted one only if a person had used the editor in the last 2 seconds, showed "Something went wrong"
 * with a "Report this problem" button, and that button opened a new GitHub issue (a URL of the project, the report in its body) in a new tab.
 *
 * Here NOTHING is sent by the editor. The report is a value (`ErrorReport`) and a text (`reportText`) that the form shows for the person to copy;
 * a page that has somewhere to send it passes `onReport(report)` (the form then also has a "Send" button that calls it), and `onError(error, report)`
 * (called as soon as the notice is raised, without the person's say: it is how a page logs; the old editor's `setLogReporter`).
 */
import type { UiWords } from "./messages";
import { applyChanges, type ActivityExport } from "./activity";

/** what a report holds: the document, what was done to it (the activity log; see activity.ts for what a keystroke does and does not record), the error */
export interface ErrorReport {
  format: 1;
  /** the grammar's name (the table's `lang`), or "" */
  language: string;
  mode: "blocks" | "structured" | "text";
  userAgent: string;
  /** the document when the report was made */
  code: string;
  /** `code` is only the start of the document: the whole was too long for a link (`issueUrl`) */
  cut?: true;
  /** the log of what was done (the same as `ed.exportActivity()`) */
  activity: ActivityExport;
  error: { message: string; stack?: string };
  /** how the error came to the editor: an action of the editor caught it ("action"), or nobody did ("uncaught" / "unhandledrejection") */
  source: "action" | "uncaught" | "unhandledrejection";
}

export const REPORT_FENCE = "cmb-report";

export const errorOf = (e: unknown): ErrorReport["error"] =>
  e instanceof Error
    ? { message: e.message, stack: e.stack }
    : { message: String(e) };

/**
 * The report as the text the form shows. It says what is in it, then holds it as JSON in a fenced block tagged `cmb-report` (as the old
 * editor's issue body did, so a script that reads those can read these: `JSON.parse` of the block is an `ErrorReport`).
 */
export function reportText(report: ErrorReport): string {
  return `What went wrong: ${report.error.message}

This is everything the report holds: the program text, the recent actions in the editor (the keys you pressed in it, which blocks you clicked or
dragged, and the text you committed, pasted or searched for), the error, and your browser. Look through it, and delete anything you would rather not
share. Nothing is sent by the editor: copy this text to where it should go.

\`\`\`json ${REPORT_FENCE}
${JSON.stringify(report, null, 1)}
\`\`\`
`;
}

/** the report back from the text of `reportText` (null if it holds none) */
export function parseReportText(text: string): ErrorReport | null {
  const m = new RegExp(
    "```json " + REPORT_FENCE + "\\n([\\s\\S]*?)\\n```"
  ).exec(text);
  if (!m) return null;
  try {
    return JSON.parse(m[1]) as ErrorReport;
  } catch {
    return null;
  }
}

/** an error nobody caught, within this many milliseconds of something done to the editor, is taken for the editor's (the old editor's 2 seconds) */
export const RECENT_MS = 2000;

/**
 * Watch `win` for uncaught errors and unhandled rejections. `recent()` says whether the editor was used just now (errors that have nothing to do with
 * the editor are none of its business). Nothing is swallowed: the listeners only look (no `preventDefault`), so the browser reports the error as it
 * would have. Returns how to stop.
 */
export function watchUncaught(
  win: Window,
  recent: () => boolean,
  found: (error: unknown, source: "uncaught" | "unhandledrejection") => void
): () => void {
  const seen = new WeakSet<object>();
  const once = (e: unknown, source: "uncaught" | "unhandledrejection") => {
    // (the same error object reaches both a handler's catch and the window: once)
    if (typeof e === "object" && e) {
      if (seen.has(e)) return;
      seen.add(e);
    }
    found(e, source);
  };
  const onError = (e: ErrorEvent): void => {
    if (recent()) once(e.error ?? e.message, "uncaught");
  };
  const onRejection = (e: PromiseRejectionEvent): void => {
    if (recent()) once(e.reason, "unhandledrejection");
  };
  win.addEventListener("error", onError);
  win.addEventListener("unhandledrejection", onRejection);
  return () => {
    win.removeEventListener("error", onError);
    win.removeEventListener("unhandledrejection", onRejection);
  };
}

/** GitHub refuses very long URLs; this leaves room for the rest of the URL (the old editor's limit) */
export const MAX_URL_LENGTH = 7500;

/** how much of an error a report that is too long for a URL keeps: what went wrong, and where, is at the start of both */
const MAX_MESSAGE = 500;
const MAX_STACK = 1000;

export const DEFAULT_REPO = "bootstrapworld/codemirror-blocks";

/**
 * The URL that opens a new GitHub issue with the report in its body, as the old editor's "Report this problem" did (`ui/bugReport.ts`): the same
 * labels and template, the report in a fenced `cmb-report` block, which `scripts/field-reports.js` reads back into a soak failure. A report too long
 * for a URL loses, until it fits, the end of a long error, then its oldest log entries (their changes are folded into `activity.base`, so a replay
 * still starts from the right text), then the end of the program; `trimmed` says that happened (the full text should go to the clipboard for the
 * person to paste over the block).
 */
export function issueUrl(
  report: ErrorReport,
  repo: string = DEFAULT_REPO,
  maxLength: number = MAX_URL_LENGTH
): { url: string; trimmed: boolean } {
  const make = (r: ErrorReport, trimmed: boolean): string => {
    const url = new URL(`https://github.com/${repo}/issues/new`);
    url.searchParams.set("labels", "bug, User Submitted, bug-report");
    url.searchParams.set("template", "bug_report.md");
    url.searchParams.set("title", "[BUG]");
    url.searchParams.set(
      "body",
      `**Describe the bug**
What happened, and what did you expect to happen?

**Steps**
Anything that is not in the log below: what you clicked or typed just before.

<details>
<summary>Debug information (sent with this report)</summary>

This is exactly what is sent: the program text, the recent actions in the editor, any error, and your browser. Look through the block below before you
submit; delete anything you would rather not share. Nothing else is sent.
${trimmed ? "\nThe full report was too long for this link, so part of it was left out (of a long error, the oldest actions or the end of the program). It was copied to your clipboard: if you can, paste it over the block below.\n" : ""}
\`\`\`json ${REPORT_FENCE}
${JSON.stringify(r)}
\`\`\`

</details>
`
    );
    return url.toString();
  };
  let sent = report;
  let url = make(sent, false);
  if (url.length <= maxLength) return { url, trimmed: false };
  const { message, stack } = report.error;
  sent = {
    ...sent,
    error: {
      message: message.slice(0, MAX_MESSAGE),
      stack: stack?.slice(0, MAX_STACK),
    },
  };
  url = make(sent, true);
  while (url.length > maxLength && sent.activity.entries.length > 0) {
    // (the oldest quarter at a time, at least one; their changes go into the starting text)
    const n = Math.max(1, Math.floor(sent.activity.entries.length / 4));
    const drop = sent.activity.entries.slice(0, n);
    let base = sent.activity.base;
    for (const e of drop) if (e.change) base = applyChanges(base, e.change);
    sent = {
      ...sent,
      activity: {
        ...sent.activity,
        base,
        dropped: sent.activity.dropped + n,
        entries: sent.activity.entries.slice(n),
      },
    };
    url = make(sent, true);
  }
  if (url.length > maxLength) {
    // (no action is left, so the log starts from the program itself: as much of it as fits, in both places)
    const cutTo = (length: number): string => {
      const code = report.code.slice(0, length);
      const activity = { ...sent.activity, base: code };
      return make({ ...sent, code, cut: true, activity }, true);
    };
    let fits = 0;
    let over = report.code.length;
    while (over - fits > 1) {
      const mid = (fits + over) >> 1;
      if (cutTo(mid).length <= maxLength) fits = mid;
      else over = mid;
    }
    url = cutTo(fits);
  }
  return { url, trimmed: true };
}

/** what the error notice needs from the editor */
export interface NoticeHost {
  /** the element (or shadow root) the notice goes in */
  parent: HTMLElement | ShadowRoot;
  /** the report of the last error, made when it is asked for (null if there is none) */
  report(): ErrorReport | null;
  onReport?: (report: ErrorReport) => void;
  /** the repository a GitHub issue goes to; false: no such button */
  reportRepo?: string | false;
  say(text: string): void;
  words?(): UiWords;
}

/**
 * The notice an error shows below the editor ("Something went wrong", with a form to copy, send or file the report). One at a time: an
 * error while it is showing is not shown again.
 */
export function createErrorNotice(host: NoticeHost) {
  let notice: HTMLElement | null = null;
  return {
    show(error: unknown): void {
      if (notice?.isConnected) return;
      const doc = host.parent.ownerDocument;
      const n = (notice = doc.createElement("div"));
      n.className = "blocks-error-notice";
      const { t, lang }: UiWords = host.words?.() ?? { t: (x) => x };
      if (lang) n.lang = lang;
      const text = `${t("Something went wrong")}: ${error instanceof Error ? error.message : String(error)}`;
      // (the sentence alone is the alert, which is what speaks it: with the form in it, "Copied" had the whole report read again)
      const what = doc.createElement("span");
      what.setAttribute("role", "alert");
      what.textContent = text;
      n.append(what, " ");
      const button = (label: string, fn: () => void): HTMLButtonElement => {
        const b = doc.createElement("button");
        b.type = "button";
        b.textContent = t(label);
        b.addEventListener("click", fn);
        return b;
      };
      const close = (): void => n.remove();
      const form = doc.createElement("div");
      form.className = "blocks-error-report";
      form.setAttribute("role", "group");
      form.setAttribute("aria-label", t("Report this problem"));
      form.hidden = true;
      const area = doc.createElement("textarea");
      area.readOnly = true;
      area.rows = 12;
      area.setAttribute("aria-label", t("The report"));
      const status = doc.createElement("span");
      status.setAttribute("role", "status");
      form.append(area);
      form.append(
        button("Copy", () => {
          area.select();
          const clip =
            host.parent.ownerDocument.defaultView?.navigator?.clipboard;
          const done = (m: string): void => {
            status.textContent = t(m);
          };
          if (clip?.writeText)
            clip.writeText(area.value).then(
              () => done("Copied"),
              () => done("Select the text and copy it")
            );
          else done("Select the text and copy it");
        })
      );
      if (host.onReport) {
        form.append(
          button("Send", () => {
            const r = host.report();
            if (!r) return;
            try {
              host.onReport?.(r);
            } catch (e) {
              // (kept open: the person can copy it instead)
              status.textContent = `${t("The report was not sent")}: ${e instanceof Error ? e.message : String(e)}`;
              return;
            }
            host.say("Report sent");
            close();
          })
        );
      }
      if (host.reportRepo !== false) {
        form.append(
          button("Open a GitHub issue", () => {
            const r = host.report();
            if (!r) return;
            const { url, trimmed } = issueUrl(r, host.reportRepo || undefined);
            const clip =
              host.parent.ownerDocument.defaultView?.navigator?.clipboard;
            // (a log too long for the link: the whole report goes to the clipboard, to paste over the block)
            if (trimmed && clip?.writeText)
              clip.writeText(reportText(r)).catch(() => undefined);
            host.parent.ownerDocument.defaultView?.open(
              url,
              "_blank",
              "noopener"
            );
            status.textContent = t(
              trimmed
                ? "The issue page is open; the full report is on your clipboard"
                : "The issue page is open: read it and submit it there"
            );
          })
        );
      }
      form.append(button("Close", close), status);
      n.append(
        button("Report this problem", () => {
          // (the report is made when the form opens: it holds the document and the log as they are then)
          area.value = reportText(host.report() ?? ({} as ErrorReport));
          form.hidden = false;
          area.focus();
        }),
        button("Dismiss", close),
        form
      );
      host.parent.appendChild(n);
    },
    remove(): void {
      notice?.remove();
    },
  };
}
