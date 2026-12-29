/**
 * The themes this build's page carries (index.html #sl-themes): each one it
 * may show, as this build writes its CSS (tools/themes.ts fills it in at build
 * time). index.html's first script puts the kept one on from it before the
 * first paint, and the engine (engine.ts) from it after, so a page only ever
 * shows its own build's version of a theme, and never one the build may not
 * show: a theme not in it is not on the page at all.
 */
import type { ThemeId } from './themes.ts';

/** The element whose JSON holds them, and the first script's. */
export const PAGE_THEMES_ID = 'sl-themes';

/**
 * What stands for a theme's own root (themeRoot) in the rules the page carries, which name it some
 * ten times each: every visit downloads them. index.html's first script and readPageThemes write
 * the theme's `root` in its place.
 */
const THEME_ROOT = '&';

/** The root with the theme `id` on, which each of its rules starts from (theme/css.ts). */
function themeRoot(id: string): string {
  return `:root[data-theme='${id}']`;
}

/** A theme's root and rules as the page carries them. No rule may have the "&" for a use of its own. */
export function shortRules(
  id: string,
  rules: readonly string[],
): { readonly root: string; readonly rules: readonly string[] } {
  const root = themeRoot(id);
  if (rules.some((rule) => rule.includes(THEME_ROOT))) {
    throw new Error(`themes: a rule of ${id} has "${THEME_ROOT}", which stands for its root`);
  }
  return { root, rules: rules.map((rule) => rule.replaceAll(root, THEME_ROOT)) };
}

/**
 * One theme as the page carries it: its CSS in the page itself, or, for a
 * theme whose rules are a look of their own (Snowball's), the address of its
 * own style sheet, fetched only where it goes on (tools/themes.ts).
 */
export type PageTheme = {
  /** The bar color the browser shows over the page with it. */
  readonly color: string;
  /** A face its words are set in, to fetch first where it is kept (a toon theme's). */
  readonly font?: string;
  /** That face's family, loaded before the theme goes on at run time (engine.ts). */
  readonly family?: string;
} & (
  | {
      /** Its CSS, rule by rule (theme/css.ts themeRules). */
      readonly rules: readonly string[];
      readonly sheet?: undefined;
    }
  | {
      /** Its style sheet's address: the same rules, in a file of their own. */
      readonly sheet: string;
      readonly rules?: undefined;
    }
);

export type PageThemes = Readonly<Partial<Record<ThemeId, PageTheme>>>;

function isPageTheme(value: unknown): value is PageTheme & { readonly root?: unknown } {
  if (typeof value !== 'object' || value === null) return false;
  const theme = value as {
    rules?: unknown;
    sheet?: unknown;
    color?: unknown;
    font?: unknown;
    family?: unknown;
  };
  const rules =
    Array.isArray(theme.rules) &&
    theme.rules.every((rule) => typeof rule === 'string') &&
    theme.sheet === undefined;
  const sheet = typeof theme.sheet === 'string' && theme.rules === undefined;
  return (
    (rules || sheet) &&
    typeof theme.color === 'string' &&
    (theme.font === undefined || typeof theme.font === 'string') &&
    (theme.family === undefined || typeof theme.family === 'string')
  );
}

/** A page, as far as reading its themes goes (the build reads this module too, with no DOM). */
interface ThemedPage {
  getElementById(id: string): { readonly textContent: string | null } | null;
}

/** The themes `doc` carries; none where it carries none or they cannot be read. */
export function readPageThemes(doc: ThemedPage): PageThemes {
  try {
    const parsed: unknown = JSON.parse(doc.getElementById(PAGE_THEMES_ID)?.textContent ?? '{}');
    if (typeof parsed !== 'object' || parsed === null) return {};
    return Object.fromEntries(
      Object.entries(parsed).flatMap(([id, theme]: [string, unknown]) => {
        if (!isPageTheme(theme)) return [];
        const { root, ...whole } = theme;
        if (whole.rules === undefined || typeof root !== 'string') return [[id, whole]];
        const rules = whole.rules.map((rule) => rule.replaceAll(THEME_ROOT, root));
        return [[id, { ...whole, rules }]];
      }),
    );
  } catch {
    return {};
  }
}
