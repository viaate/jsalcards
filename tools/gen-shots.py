# Writes tools/shots.txt: name, status bar time, launch arguments.
TIME = {"s41": "8:41", "closed-today": "6:12"}
rows = []
for way in (1, 2, 4, 5, 6):
    for state in TIME:
        for look in ("light", "dark"):
            rows.append((f"phone-{way}-{state}-{look}", TIME[state], f"-scene phone -way {way} -state {state} -look {look}"))
PAGES = {1: [("small", 0)], 2: [("small", 0)], 4: [("small", 0), ("small", 1), ("wide", 0), ("wide", 1), ("wide", 2)],
         5: [("small", 0), ("small", 1)], 6: [("wide", 0), ("wide", 1), ("wide", 2)]}
for m in (0, 1):
    for way, fams in PAGES.items():
        for fam, page in fams:
            for look in ("light",) if m or way in (5, 6) else ("light", "dark"):
                rows.append((f"{'measure' if m else 'cells'}-{way}-{fam}-{page}" + ("-dark" if look == "dark" else ""), "9:41",
                             f"-scene cells -way {way} -family {fam} -page {page} -look {look}" + (" -measure 1" if m else "")))
rows.append(("numbers", "9:41", "-scene numbers -look light"))
open("tools/shots.txt", "w").write("".join(" ".join(r) + "\n" for r in rows))
print(len(rows))
