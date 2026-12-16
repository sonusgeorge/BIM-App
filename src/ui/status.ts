import { button, el, icon } from "./icons";
let timer = 0;
const toast = el("div", "status-toast");
toast.hidden = true;
toast.role = "status";
const progress = el("div", "progress");
progress.hidden = true;
progress.role = "status";
document.body.append(toast, progress);

export function showStatus(message: string, kind: "info" | "error" = "info") {
  toast.hidden = false;
  toast.dataset.kind = kind;
  toast.innerHTML = icon(kind === "error" ? "warning-circle" : "check-circle");
  toast.append(
    el("span", "", message),
    button("x", "Dismiss", () => (toast.hidden = true)),
  );
  clearTimeout(timer);
  timer = window.setTimeout(() => (toast.hidden = true), kind === "error" ? 9000 : 3200);
}

export function showProgress(label: string, fraction?: number, cancel?: () => void) {
  if (!label) {
    progress.hidden = true;
    return;
  }
  progress.hidden = false;
  const bar = el("progress");
  if (fraction != null) bar.value = fraction;
  const text = el("span", "", label);
  progress.replaceChildren(text);
  if (fraction != null) progress.append(el("b", "", Math.round(fraction * 100) + "%"));
  if (cancel) progress.append(button("x", "Cancel opening", cancel));
  progress.append(bar);
}

export function failure(error: unknown) {
  showStatus(error instanceof Error ? error.message : String(error), "error");
}
export function run(task: Promise<unknown>) {
  task.catch(failure);
}
