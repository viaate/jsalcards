/**
 * The app's themes on the school pages. The app keeps the theme a device chose (theme/event.ts
 * THEME_STORAGE_KEY) and never follows the system's: a first visit is always Midnight,
 * whose tokens are on :root itself. Every other theme is a block of the same tokens on :root[data-theme], from
 * the app's own palettes (theme/css.ts), in the pages' one style sheet; and one small script,
 * named in every page's head before that sheet, puts the kept one on before the first paint. With
 * no script, or nothing kept, a page is Midnight, whole.
 *
 * Read by the pages' writer alone (tools/school-pages-writer.ts): the live refresh carries none.
 */

import { themeProperties } from '../theme/css.ts';
import { THEME_STORAGE_KEY } from '../theme/event.ts';
import { SNOWBALL_FONT } from '../theme/snowball.ts';
import { THEMES_UNRELEASED, THEME_IDS, themeOf } from '../theme/themes.ts';

/** The tokens the pages' CSS reads (style.ts), as the app's panels name them. */
export const PAGE_TOKENS: readonly string[] = [
  '--bg',
  '--surface-1',
  '--surface-2',
  '--border-1',
  '--border-2',
  '--text-1',
  '--text-2',
  '--text-3',
  '--status-closed',
  '--status-delayed',
  '--status-remote',
  '--status-early-dismissal',
];

/** The themes a page may show, Midnight (the pages' own) first. */
const SHOWN = THEME_IDS.filter((id) => !THEMES_UNRELEASED.has(id)).map(themeOf);

function tokens(theme: ReturnType<typeof themeOf>): string {
  return themeProperties(theme)
    .filter(([name]) => PAGE_TOKENS.includes(name))
    .map(([name, value]) => `${name}:${value}`)
    .join(';');
}

/** The statuses' colors in Daylight, for a page on white paper. */
export const STATUS_COLORS_ON_WHITE = tokens(themeOf('daylight'))
  .split(';')
  .filter((token) => token.startsWith('--status-'))
  .join(';');

/** Arial or its like at Geist's own width and height, for the words until Geist comes. */
const FALLBACK = [
  ['400', 'Arial', '101.5%'],
  ['600', 'Arial Bold', '99.5%'],
]
  .map(
    ([weight, local, size]) =>
      `@font-face{font-family:'Geist Fallback';font-weight:${String(weight)};src:local('${String(local)}'),local('Liberation Sans${weight === '600' ? ' Bold' : ''}'),local('Roboto${weight === '600' ? ' Bold' : ''}');size-adjust:${String(size)};ascent-override:99%;descent-override:29%;line-gap-override:0%}`,
  )
  .join('\n');

/** Every theme's tokens, Midnight's on :root itself, and Snowball's face. */
export const THEMES_CSS = `${FALLBACK}\n${SHOWN.map((theme) =>
  theme.id === 'midnight'
    ? `:root{color-scheme:dark;${tokens(theme)};--font:'Geist Variable','Geist Fallback',system-ui,sans-serif}`
    : `:root[data-theme=${theme.id}]{color-scheme:${theme.scheme};${tokens(theme)}${
        theme.id === 'snowball'
          ? `;--font:'${SNOWBALL_FONT}','Geist Variable','Geist Fallback',system-ui,sans-serif`
          : ''
      }}`,
).join('\n')}`;

/**
 * The script: the kept theme's id on the root, where the page has its tokens (anything else kept
 * is Midnight), and the browser's bar in its ground, as the app has it; again when the app in
 * another tab changes it.
 */
export function themeScript(): string {
  const grounds = JSON.stringify(
    Object.fromEntries(SHOWN.map((theme) => [theme.id, theme.tokens.bg])),
  );
  return `(()=>{let d=document,g=${grounds},m=d.createElement('meta'),s=()=>{let t;try{t=JSON.parse(localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})).id}catch{}t=Object.hasOwn(g,t)?t:'midnight';d.documentElement.dataset.theme=t;m.content=g[t]};m.name='theme-color';s();d.head.append(m);addEventListener('storage',s)})()\n`;
}
