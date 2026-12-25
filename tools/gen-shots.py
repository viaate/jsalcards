# Writes tools/shots.txt: name, status bar time, launch arguments.
TIME = {"s41": "8:41", "s72": "8:41", "closed-today": "6:12", "closed-tomorrow": "8:55", "delayed": "6:12", "no-school": "9:20", "old": "10:41", "long-name": "8:41"}
rows = []
def phone(way, state, look): rows.append((f"phone-{way}-{state}-{look}", TIME[state], f"-scene phone -way {way} -state {state} -look {look}"))
for way in (1, 2, 3, 7, 4, 5, 6):
    for state in ("s41", "closed-today"):
        phone(way, state, "light" if (way + (state == "s41")) % 2 else "dark")
for m in (0, 1):
    for way in (1, 2, 3, 7, 4, 5, 6):
        fams = [("small", 0)] if way in (1, 2, 3, 7) else [("small", 0), ("wide", 0), ("wide", 1)]
        for fam, page in fams:
            rows.append((f"{'measure' if m else 'cells'}-{way}-{fam}-{page}", "9:41", f"-scene cells -way {way} -family {fam} -page {page} -look light" + (" -measure 1" if m else "")))
rows.append(("cells-4-small-0-dark", "9:41", "-scene cells -way 4 -family small -page 0 -look dark"))
rows.append(("cells-4-wide-0-dark", "9:41", "-scene cells -way 4 -family wide -page 0 -look dark"))
for n, t, r in [x for x in rows if x[0][:8] in ("phone-1-", "phone-2-", "phone-3-")]:
    rows.append((n + "-left", t, r + " -side left"))
open("tools/shots.txt", "w").write("".join(" ".join(r) + "\n" for r in rows))
print(len(rows))
