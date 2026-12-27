# The Mac's proof of the widgets and the live card

No part of the app. For the branch side/app-join alone, by `.github/workflows/join-proof.yml`: six jobs beside each other on GitHub's
Macs, on a push that changes a file under `ios/` or `proof/`. The app reads its files from a server on that Mac with made-up schools, on a
simulator, and each job keeps its pictures for seven days. A job is red where its test did not pass or the app crashed; what a step did not find
is in the log ("PROOF not ..."), and the pictures are for a person to look at.

- `looks/`: the Home Screen's widget on an iPhone, its three looks beside each other.
  - `color`: all three looks in small, medium and large, with no school picked, no data, a chance in the evening, closed in the morning, delayed,
    closed tomorrow and a Saturday, each in the light and the dark look.
  - `dress`: the same moments, tinted and clear.
  - `picking`: a tap on each look, and the widget's own editor: the list of schools, which begins with "My School", and the looks.
  - `sheet.py` puts every moment of a job on one sheet, `looks-states.png`.
- `card/`: the live card in the simulator's own Messages, sent and received, before it is told anything, live, closed, without a network, light and
  dark, on an iPhone (`phone`) and an iPad (`ipad`). The few lines of the app it changes are in `change.py`. `run.sh small`, which the workflow
  does not start, does the same on a small iPhone and then takes the app away.
- `alerts/`: alerts and the storm card, by a workflow of their own (`alerts-proof.yml`, for the branch side/real-alerts alone), five jobs
  beside each other. `turn`: the switch turned on for real, from Settings and from My School, by somebody old enough, too young and saying
  no to iOS, on a phone that never had the app, against a server on that Mac (`server.py`), which then hands the simulator an alert as the
  sender writes one; and iOS's answer about age by stand-ins. `states` and `small` (a small iPhone): every state in the light and the
  dark look and at the largest text. `card`: the storm card on the Lock Screen and in the island. `again.sh` makes the first start of one
  UI test on six simulators just made, and keeps what the app's main thread does meanwhile.
- `tap/`: one UI test, fifty times, with what the app heard of its taps.
