"""A try, on one branch only. paces.py <file.said> ...: for each move of the map, the words of the engine and the changes of the pace."""
import pathlib
import sys

for name in sys.argv[1:]:
    rows = [line.split(" ", 1) for line in pathlib.Path(name).read_text().splitlines() if line.strip()]
    rows = [(float(at), word) for at, word in rows]
    bursts = [[]]
    for at, word in rows:
        if bursts[-1] and at - bursts[-1][-1][0] > 0.9:
            bursts.append([])
        bursts[-1].append((at, word))
    print(pathlib.Path(name).name)
    pace = "never set"
    for burst in bursts:
        words = [word for _, word in burst]
        count = lambda start: sum(w.startswith(start) for w in words)
        paces = [w.split()[1] for w in words if w.startswith("pace")]
        was, pace = pace, paces[-1] if paces else pace
        first = next((w for w in words if w.startswith(("will", "moves", "did"))), "-")
        more = [w for w in words if w.startswith(("torn", "rate"))]
        print(f"  {burst[0][0] - rows[0][0]:7.2f} s, {burst[-1][0] - burst[0][0]:5.2f} s long: first '{first}', will {count('will')}, moves {count('moves')} ({sum(w == 'moves held' for w in words)} held), did {count('did')}, idle {count('idle')} ({sum(w == 'idle held' for w in words)} held); pace changed {len(paces)} times, {was} to {pace}{'; ' + ', '.join(more) if more else ''}")
