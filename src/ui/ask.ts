import { button, el, icon } from "./icons";

export interface Suggestion {
  glyph: string;
  text: string;
  note?: string;
  run: () => void;
}

/** The "ask anything" field: opens over the page, answers as you type. */
export function askBar(
  host: HTMLElement,
  examples: () => string[],
  answer: (text: string) => Suggestion | null,
) {
  const open = button("sparkle", "Ask or tell the viewer (Ctrl+K)", show);
  open.className = "ask-open";
  open.append(el("span", "", "Ask or tell the viewer"), el("kbd", "", "Ctrl K"));
  host.append(open);
  const dialog = el("dialog", "ask");
  const form = el("form");
  form.method = "dialog";
  const input = el("input");
  input.placeholder = "Try “windows on level 2” or “sunset in December”";
  input.ariaLabel = "Ask or tell the viewer";
  input.autocomplete = "off";
  input.spellcheck = false;
  const list = el("div", "ask-list");
  form.innerHTML = icon("sparkle");
  form.append(input);
  dialog.append(form, list);
  document.body.append(dialog);

  const row = (s: Suggestion) => {
    const b = button(s.glyph, s.text, () => {
      dialog.close();
      s.run();
    });
    b.append(el("span", "", s.text));
    if (s.note) b.append(el("small", "", s.note));
    return b;
  };
  let current: Suggestion | null = null;
  function render() {
    const text = input.value.trim();
    current = text ? answer(text) : null;
    list.replaceChildren();
    if (current) list.append(row(current));
    else if (text.length > 2)
      list.append(
        el("p", "muted", "Nothing in this model matches that yet. Name an element, a floor, a time or an action."),
      );
    if (!text)
      for (const example of examples()) {
        const s = answer(example);
        if (s) list.append(row({ ...s, text: example, note: undefined }));
      }
  }
  function show() {
    if (document.querySelector("dialog[open]")) return;
    input.value = "";
    render();
    dialog.showModal();
    input.focus();
  }
  input.oninput = render;
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!current) return;
    dialog.close();
    current.run();
  };
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  dialog.onkeydown = (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const stops = [input, ...list.querySelectorAll("button")];
    const at = stops.indexOf(document.activeElement as HTMLInputElement);
    stops[(at + (e.key === "ArrowDown" ? 1 : stops.length - 1)) % stops.length].focus();
  };
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (!open.disabled) show();
    }
  });
  return { show, enable: (on: boolean) => (open.disabled = !on) };
}
