# The Mac's proof of the widgets

No part of the app: each runs on GitHub's Macs, on a push to its own branch. The app reads its files from a server on
that Mac with made-up schools, on a simulator.

For the branch side/app-home alone, by `.github/workflows/home-proof.yml`:

- `home/`: the Home Screen's widget, small, medium and large, on an iPhone and an iPad. `sheet.py` puts every
  state on one sheet, `home-screen-sheet.png`.

For the branch side/app-looks alone, by `.github/workflows/looks-proof.yml`:

- `looks/`: the widget's three looks beside each other, in every state, picked in the gallery and in the widget's editor. On the
  iPad a night map is added with the app from before there were looks, and then the new app is put over it. `run.sh entity`, which the workflow no longer starts, runs the
  editor's test on the app as it was while a school was an entity of App Intents. `sheet.py` makes
  `looks-screen-sheet.png` and `looks-states.png`.
