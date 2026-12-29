import css from './map-parts.css?inline';

let style: HTMLStyleElement | null = null;

/** Puts the style of the map's own parts (map-parts.css) in the page, once, before the map is made. */
export function addMapStyle(): void {
  if (style?.isConnected === true) return;
  style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
}
