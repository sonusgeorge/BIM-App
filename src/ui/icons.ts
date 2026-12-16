import { paths, size } from "./icons.generated";

export function icon(name: string) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 ' +
    size +
    " " +
    size +
    '" fill="currentColor">' +
    paths[name] +
    "</svg>"
  );
}

export function button(glyph: string, title: string, action: () => void, label = "") {
  const b = document.createElement("button");
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.innerHTML = icon(glyph);
  if (label) b.append(document.createTextNode(label));
  b.onclick = action;
  return b;
}
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

export function field(placeholder: string) {
  const wrap = el("label", "search");
  wrap.innerHTML = icon("magnifying-glass");
  const input = el("input");
  input.type = "search";
  input.placeholder = placeholder;
  input.setAttribute("aria-label", placeholder);
  wrap.append(input);
  return { wrap, input };
}
