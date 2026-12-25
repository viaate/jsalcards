# The Mac's proof of the widgets and the live card

For the branch side/app-one alone, and no part of the app: `.github/workflows/widgets-proof.yml` runs them on
GitHub's Macs, on a push to that branch.

- `lock/`: the app with its extensions, its files read from a server on that Mac with made-up schools, on a simulator.
  A test puts both widgets on the simulator's own Lock Screen by hand, and photographs it as the clock and the served
  files change. Of the app's code only the three addresses are another, and that iOS lets it read from the Mac.
- `card/`: the live card's own proof, from side/shots-card, with the few lines it changes in `change.py`. For the branch side/app-text
  `.github/workflows/live-text-proof.yml` runs it too, on a small iPhone and an iPad as well.
- `store/`: `store.sh archive`, then an export of it with a made-up team and no account, which must fail: it shows whether
  Xcode refuses the archive itself, or only misses the account.

For the branch side/app-home alone, by `.github/workflows/home-proof.yml`:

- `home/`: the same for the Home Screen's widget, small, medium and large, on an iPhone and an iPad. `sheet.py` puts every
  state on one sheet, `home-screen-sheet.png`.

For the branch side/app-looks alone, by `.github/workflows/looks-proof.yml`:

- `looks/`: the widget's three looks beside each other, in every state, picked in the gallery and in the widget's editor. On the
  iPad a night map is added with the app from before there were looks, and then the new app is put over it. `sheet.py` makes
  `looks-screen-sheet.png` and `looks-states.png`.
