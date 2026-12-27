/** How long a panel keeps the habit block's place under the chance free for it. */
export const HABIT_WAIT_MS = 1000;

/**
 * Where a panel shows its habit block (HabitCard.svelte): right under the chance, or, where its row
 * is not in a second after the chance is drawn, below what explains the chance, for as long as the
 * panel shows this place. So it never pushes down what someone is reading. `drawn`: the place
 * (its id) while its chance is on the panel, else null.
 */
export function habitPlace(drawn: () => string | null): {
  readonly low: boolean;
  /** The block has its row and is on the panel. */
  shown: () => void;
} {
  let low = $state(false);
  let of: string | null = null;
  let there = false;
  $effect(() => {
    const id = drawn();
    if (id === null) return;
    if (id !== of) {
      of = id;
      there = false;
      low = false;
    }
    const timer = setTimeout(() => {
      if (!there) low = true;
    }, HABIT_WAIT_MS);
    return () => {
      clearTimeout(timer);
    };
  });
  return {
    get low() {
      return low;
    },
    shown: () => {
      there = true;
    },
  };
}
