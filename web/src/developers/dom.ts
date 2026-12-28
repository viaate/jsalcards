/** Makes an element. Text is always set as text, so no name of a key is ever read as markup. */
export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  ...inside: (Node | string | null)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className !== '') element.className = className;
  element.append(...inside.filter((each) => each !== null));
  return element;
}

export function button(words: string, className: string, act: () => void): HTMLButtonElement {
  const element = make('button', className, words);
  element.type = 'button';
  element.addEventListener('click', act);
  return element;
}

/** A thin bar of how much is used. The words beside it say the same. */
export function bar(used: number, limit: number): HTMLElement {
  const fill = make('i', '');
  fill.style.width = `${String(limit > 0 ? Math.min(100, (used / limit) * 100) : 0)}%`;
  const element = make('div', 'bar', fill);
  element.setAttribute('aria-hidden', 'true');
  return element;
}

/** Puts `text` on the clipboard and says so on the button for two seconds; false where it can't. */
export async function copyText(
  text: string,
  from: HTMLButtonElement,
  copied: string,
): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return false;
  }
  const words = from.dataset.words ?? from.textContent;
  from.dataset.words = words;
  from.textContent = copied;
  setTimeout(() => {
    from.textContent = words;
  }, 2000);
  return true;
}
