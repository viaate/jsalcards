"""One round of the app's own tests: how each start of the flick's test went, and all the app wrote down of those that failed: python3
round.py <out> <round>."""
import os, re, sys

out, number = sys.argv[1:3]
log = os.path.join(out, f"round-{number}.log")
turns, now = [], None
for line in open(log, errors="replace") if os.path.exists(log) else []:
    if found := re.match(r"Test Case .*testAFlickUncoversDelete\]' (started|passed|failed)", line):
        if found[1] == "started":
            now = {"end": "never ended", "said": []}
            turns.append(now)
        elif now:
            now["end"] = line.split("]' ")[1].strip()
    elif re.match(r"Test Case .*testDarkMap.* (passed|failed)", line):
        print("  ", line.split("Tests.MapTextTests ")[-1].strip()[:90])
    elif now and ("the app heard" in line or "error:" in line or "Synthesize event" in line or "Setting appearance" in line or "Launch com" in line):
        now["said"].append(line.strip()[-150:])
starts = []
heard = os.path.join(out, f"round-{number}-heard.txt")
for line in open(heard, errors="replace") if os.path.exists(heard) else []:
    time, _, words = line.rstrip("\n").partition(" ")
    try:
        time = float(time)
    except ValueError:
        continue
    if words == "the app starts" or not starts:
        starts.append([])
    starts[-1].append((time, words))
for turn, one in enumerate(turns):
    print(f"   start {turn + 1}: {one['end']}")
    for words in one["said"]:
        print("        ", words)
    if one["end"].startswith("passed") or turn >= len(starts):
        continue
    lines = starts[turn]
    down = next((time for time, words in lines if words.startswith("touch 0")), lines[0][0])
    for time, words in lines:
        print(f"      {time - down:8.3f}  {words[:120]}")
