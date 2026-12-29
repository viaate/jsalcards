"""What the app heard in the cases that brought no Delete, and in one of each way that did: python3 read.py <out>."""
import collections, glob, os, re, sys

out = sys.argv[1]
for mark in ("idle-", "still-", "busy-"):
    logs = glob.glob(os.path.join(out, mark + "test*.log"))
    heard = os.path.join(out, mark + "heard.txt")
    if not logs or not os.path.exists(heard):
        print(mark, "has nothing")
        continue
    lines = []
    for line in open(heard, errors="replace"):
        time, _, words = line.rstrip("\n").partition(" ")
        try:
            lines.append((float(time), words))
        except ValueError:
            pass
    told = collections.Counter()
    for line in open(logs[0], errors="replace"):
        found = re.search(r"PROOF \S*?case\t(.*)", line)
        if not found:
            continue
        where, way, said, began, ended, seen = found.group(1).strip().split("\t")
        began, ended, seen = float(began), float(ended), float(seen)
        told[(where, way, said)] += 1
        if said == "Delete" and told[(where, way, said)] > (1 if mark != "busy-" else 3):
            continue
        print(f"\n{mark}{where} | {way} | {said} | the test's swipe took {ended - began:.2f} s")
        touches = 0
        for time, words in lines:
            if began - 0.3 <= time <= seen + 0.2:
                if words.startswith("touch 1"):
                    touches += 1
                    if touches > 6 and touches % 10:
                        continue
                print(f"   {time - began:7.3f}  {words}")
