"""How each way went, and what the app heard and did in the cases that brought no Delete, or lost it again: python3 read.py <out> <mark>."""
import collections, glob, os, re, sys

out, mark = sys.argv[1:3]
lines = []
heard = os.path.join(out, mark + "heard.txt")
for line in open(heard, errors="replace") if os.path.exists(heard) else []:
    time, _, words = line.rstrip("\n").partition(" ")
    try:
        lines.append((float(time), words))
    except ValueError:
        pass
cases = []
for name in glob.glob(os.path.join(out, mark + "test*.log")):
    for line in open(name, errors="replace"):
        found = re.search(r"PROOF \S*?case\t(.*)", line)
        if found:
            way, said, began, ended, seen, over = found.group(1).strip().split("\t")
            cases.append((way, said, float(began), float(ended), float(seen), float(over)))
print(mark, len(cases), "cases;", len(lines), "lines of the app")
for (way, said), many in sorted(collections.Counter(case[:2] for case in cases).items()):
    print(f"   {many} x {way}: {said}")
shown = collections.Counter()
for way, said, began, ended, seen, over in cases:
    kind = "Delete" if said.startswith("Delete (") else "lost"
    shown[(way, kind)] += 1
    if shown[(way, kind)] > (1 if kind == "Delete" else 3):
        continue
    print(f"\n{mark}{way} | {said} | the swipe took {ended - began:.2f} s, seen after {seen - began:.2f}")
    # From the app's start: the looks and the drawings; of the finger: all.
    began = next((time for time, words in lines if began <= time <= over and words.startswith("touch 0")), began)
    start = max((time for time, words in lines if time < began and words.startswith("the look of") and time > began - 90), default=began - 5)
    drawn = 0
    for time, words in lines:
        if not start - 20 <= time <= over + 0.2:
            continue
        if time < began - 0.5 and not words.startswith(("the look", "the list", "no frame")):
            continue
        if words.startswith("the list"):
            drawn += 1
            if drawn > 12:
                continue
        print(f"   {time - began:7.3f}  {words[:110]}")
