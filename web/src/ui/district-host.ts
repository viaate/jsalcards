/**
 * The district panel (ui/DistrictPanel.svelte), started by the app's services
 * the first time a district opens (app/boot.ts): the page's first script holds
 * none of it. It goes on the page's stage, where the school and area panels go,
 * and shows what it is handed (ui/DistrictHost.svelte).
 */

import { mount, unmount } from 'svelte';

import type { DistrictSchoolView, DistrictView } from '../app/district';
import DistrictHost from './DistrictHost.svelte';

export interface DistrictPanelOptions {
  /** Closes the district: the address holds nothing open then. */
  readonly onclose: () => void;
  /** Opens a school from the list, as a pick of it on the map would. */
  readonly onschool: (school: DistrictSchoolView) => void;
  /** The panel came or went, or its sheet moved: the map's labels make room for it. */
  readonly onchange: () => void;
  /** The open district's own link (state/url-store.ts shareUrl), or null for none. */
  readonly link?: () => string | null;
}

export interface DistrictPanelHost {
  /** Shows this view, or nothing (null); `focus` after a pick. */
  show(view: DistrictView | null, focus?: boolean): void;
  /** The panel's element while it shows. */
  panel(): HTMLElement | undefined;
  /** Takes it off the page. */
  destroy(): void;
}

export function startDistrictPanel(
  stage: HTMLElement,
  options: DistrictPanelOptions,
): DistrictPanelHost {
  // What DistrictHost.svelte exports.
  const host: Pick<DistrictPanelHost, 'show' | 'panel'> = mount(DistrictHost, {
    target: stage,
    props: options,
  });
  return {
    show: (view, focus) => {
      host.show(view, focus);
    },
    panel: () => host.panel(),
    destroy: () => {
      void unmount(host);
    },
  };
}
