# Writes tools/shots.txt: name, status bar time, launch arguments. The Home Screen's widgets are shot on the
# simulator's own Home Screen (UITests/Probe.swift); here are the Lock Screen's two and the words for the sheets.
rows = [("labels", "9:41", "-scene labels"), ("numbers", "9:41", "-scene numbers")]
rows += [(f"phone-{way}-{state}-dark", time, f"-scene phone -way {way} -state {state} -look dark")
         for way, state, time in ((1, "s41", "8:41"), (2, "closed-today", "6:12"))]
rows += [(f"table-{home}-{size}", "9:41", f"-scene home -home {home} -size {size}") for home in ("night", "hill", "tonight") for size in ("small", "medium")]
rows += [("table-night-large", "9:41", "-scene home -home night -size large")]
open("tools/shots.txt", "w").write("".join(" ".join(r) + "\n" for r in rows))
print(len(rows))
