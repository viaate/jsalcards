/**
 * The entry tools/school-pages.ts bundles into pages/live.<hash>.js: the live refresh (live.ts)
 * with the settings the build gives it as `__PAGES_LIVE__`.
 */

import { start } from './live.ts';
import type { LiveSettings } from './live.ts';

declare const __PAGES_LIVE__: LiveSettings;

start(__PAGES_LIVE__);
