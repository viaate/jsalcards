# The Mac's proof of the Home Screen's widget

For the branch side/app-home alone, and no part of the app: `.github/workflows/home-proof.yml` runs it on GitHub's Macs, on a
push to that branch.

- `home/`: the app with its extensions, its files read from a server on that Mac with made-up schools, on a simulator of an
  iPhone and an iPad. A test puts the widget on the simulator's own Home Screen by hand, small, medium and large, and
  photographs it as the clock and the served files change. Of the app's code only the three addresses are another, and that
  iOS lets it read from the Mac. `sheet.py` puts every state on one sheet, `home-screen-sheet.png`.
