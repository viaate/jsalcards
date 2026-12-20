import { copy } from '../../copy';

/**
 * Labels for MapLibre's controls, keyed by MapLibre's string ids, in the site's own words
 * (copy.map). Pass it as the map's `locale` option so no English default reaches the page. It
 * loads with the map's code, after the first paint, so the page's first script carries none of
 * MapLibre's ids.
 */
export const mapLocale: Readonly<Record<string, string>> = Object.freeze({
  'Map.Title': copy.map.label,
  'NavigationControl.ZoomIn': copy.map.zoomIn,
  'NavigationControl.ZoomOut': copy.map.zoomOut,
  'NavigationControl.ResetBearing': copy.map.resetNorth,
  'AttributionControl.ToggleAttribution': copy.map.attribution,
  'Popup.Close': copy.map.closePopup,
});
