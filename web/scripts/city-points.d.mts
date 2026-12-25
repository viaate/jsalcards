/** Types of scripts/city-points.mjs, for the tests that check it. */
export function cityPoints<
  City extends {
    readonly name: string;
    readonly state: string;
    readonly lat: number;
    readonly lon: number;
  },
>(
  cities: readonly City[],
  schools: readonly { readonly sub: string; readonly lat: number; readonly lon: number }[],
  metresBetween: (lon1: number, lat1: number, lon2: number, lat2: number) => number,
): { cities: City[]; moved: string[] };
