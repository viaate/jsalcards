# The Mac's proof of the widgets and the live card

For the branch side/app-widgets alone, and no part of the app: `.github/workflows/widgets-proof.yml` runs them on
GitHub's Macs, on a push to that branch.

- `lock/`: the app with its extensions, its files read from a server on that Mac with made-up schools, on a simulator.
  A test puts both widgets on the simulator's own Lock Screen by hand, and photographs it as the clock and the served
  files change. Of the app's code only the three addresses are another, and that iOS lets it read from the Mac.
- `card/`: the live card's own proof, from side/shots-card, with the few lines it changes in `change.patch`.
- `store/`: `store.sh archive`, then an export of it with a made-up team and no account, which must fail: it shows whether
  Xcode refuses the archive itself, or only misses the account.
