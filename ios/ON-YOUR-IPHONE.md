# Snowlight on your iPhone

There are two ways. **TestFlight** is the easy one: no cable, no Mac, and a build works for 90
days. It needs a paid Apple Developer account: yours, or one of another adult who invites you.
**From your Mac** is free, but the app stops opening after 7 days and you do it again.

## With TestFlight

TestFlight is Apple's own app for trying apps before they are in the App Store.

Once:

1. **Wait until the developer account is active.** Apple writes a mail to the person who signed up for it.
   If that is another adult, they say yes to Apple's agreements. Then they open Users and Access on
   appstoreconnect.apple.com, tap the plus sign and invite you as Admin. Say yes in the mail you get
   within 3 days.
2. **Do the steps in `README.md`, "To the App Store"**, one after the other, in Safari on the iPhone:
   say yes to Apple's agreements, make the identifier, make the app, make the key, and put the four
   values in GitHub's secrets. If a page looks cut off, tap the page menu beside the address and choose
   Request Desktop Website. If the account is another adult's, some steps are theirs: the table there
   says which. The key is like a password to the account. Put it in GitHub's secret box
   and nowhere else. Never paste it into a chat.
   The key is a file that ends in `.p8`, and Apple lets you download it once. In the Files app, open
   Downloads. Tap More (the three dots), View Options, Show All Extensions. Touch and hold the file, tap
   Rename and change `.p8` at the end to `.txt`. Tap the file, touch and hold the text, tap Select All,
   then Copy, and paste it into GitHub's Secret box. Keep the file. If the text will not open, use a
   computer you trust.
3. **Tell the lead it is done.** The lead sends the first build. It takes about half an hour.
4. **Add yourself as a tester.** On appstoreconnect.apple.com, open your app and tap TestFlight.
   Next to Internal Testing, tap the plus sign, give the group a name, leave "Enable automatic
   distribution" ticked and tap Create. Then tap Invite Testers, tick your name and tap Add.
   If the account is another adult's and your name is not there, say yes to the invitation first (step 1).
   If its 3 days are over, they send it again.
5. **On the iPhone, get TestFlight from the App Store.** Open it, sign in with the same Apple
   Account, and tap Install beside Snowlight.

After that, each new build shows up in TestFlight by itself. Tap Update to get it. A build works for
90 days, and a newer one starts the 90 days again. This copy never says that it stops opening in
Settings: TestFlight itself shows how many days are left.

If you had Snowlight from your Mac before, you now see it twice, because Apple counts them as two
apps. Your schools are not carried over, so pick them again in the new one. Then remove the old one:
press and hold its icon, and tap Remove App.

The same build can go to the App Store. That is a page to fill in and a button to press, and Apple
then looks at the app before anyone can get it.

## From your Mac, for free

This needs no developer account: only your own Apple Account (what used to be called your Apple
ID), the free one you already have. Nothing to buy, nothing to sign up for.

### What you do once

1. **Get Xcode.** On the Mac, open the App Store, search for Xcode and click Get. It is large,
   so let it finish. Then open Xcode once. If it asks to install more parts, click Install and
   keep iOS ticked; if it shows a licence, click Agree. When its welcome window shows, you can
   close it.
2. **Sign in to Xcode with your Apple Account.** In Xcode, choose Xcode > Settings from the
   menu at the top left of the screen, then click Apple Accounts. Click the + at the bottom
   left, choose Apple Account and sign in. When your name shows with "Personal Team" beside
   it, close the window. Your password goes only into Apple's own window: the script never
   sees it, never asks for it and never keeps it.
3. **Plug the iPhone in and pair it.** With Xcode open, plug the iPhone into the Mac with its
   cable and unlock the phone. When the phone asks "Trust This Computer?", tap Trust and enter
   the phone's passcode. Then, in Xcode, choose Xcode > Open Developer Tool > Device Hub (or
   click the list of devices at the top of the Xcode window and choose Manage Devices...).
   Click your iPhone in the list on the left; if a Pair button shows, click it and do what it
   says. Pairing is what makes the Developer Mode switch show on the phone.
4. **Turn on Developer Mode.** On the iPhone, open Settings > Privacy & Security, scroll to
   the bottom, tap Developer Mode, turn it on and tap Restart. After the phone restarts,
   unlock it, swipe up, tap Enable and enter the passcode. (If Developer Mode is not there, do
   step 3 again: it only shows once the phone is paired.)
5. **Tell the lead it is ready**, and leave the phone plugged in and unlocked. The lead runs
   the script on the Mac. The first time takes about ten minutes; later times a few. The first
   run that tries the live card and the Lock Screen widgets ("Good to know" below) can take about twenty.

If something is missing, the script stops and says in one sentence what to tap or click.
Do that, then tell the lead to run it again.

### The first time only

- The first time the phone is plugged in, the Mac spends a few minutes getting it ready (Xcode
  says Preparing). Keep the phone plugged in and unlocked until it is done.
- If the Mac shows a box asking to let "codesign" use a key in your keychain, type the Mac's
  login password and click Always Allow.
- If the phone says the developer is not trusted when you open the app, open Settings >
  General > VPN & Device Management, tap your Apple Account under Developer App, tap Trust,
  then Trust again. Then tap the Snowlight icon.

### Every 7 days

An app put on a phone with a free Apple Account stops opening 7 days after Xcode made its
signing profile. That is Apple's rule for free accounts, not a fault. The app says the day and
time itself: at the foot of its Settings, and at the top of My School in its last two days. Tap
"Remind me the day before" in Settings and your phone reminds you once, the evening before.

To renew it, plug the phone in, unlock it and ask the lead to run the script again, before that day
or after it. Each time, Xcode makes a new profile, good for 7 more days, and the script says the new
day. (To get one, it moves the old profiles of this app, its live card and its widgets, and of no other app, into a
folder beside them on the Mac. It deletes nothing.) Your schools and the choices you made in the app stay.

If the script ends with "Xcode got no new profile", the app is on the phone but the day has not
moved. The same line says why and what to do. Most often you sign in to Xcode again (step 2 above).

### Good to know

- The script first tries the app with two extra parts: the live card for Messages ("Text a live update" on a
  school's page) and its widgets. Two are for the Lock Screen, a round one and a wide one, with your school's chance of no school.
  To add one: pick your school in Snowlight, hold the Lock Screen, tap Customize, tap under the clock and choose Snowlight.
  For the Home Screen there is the night map, small, medium and large: hold the Home Screen, tap Edit, Add Widget, and choose Snowlight.
  Open the app once for half a minute first: it draws the map for the widget.
  If Apple does not sign them for a free account, the script puts the app on the phone without them, and
  then the button "Text a live update" and the widgets are not there. The script says which of the two happened. If the app with
  them does not open even after you tapped Trust, tell the lead: a run without them puts
  the app alone on the phone.
- A live card moves by itself, while its chat is open, on phones that have Snowlight. If it says "Tap to see
  this.", tap it once. A tap on a card that shows its ring opens that school in Snowlight. Anyone else gets a picture of it with the time it was sent and snowlightmap.com
  under it. That picture does not change.
- Apple lets a free Apple Account keep at most three apps like this on one phone at a time,
  and make at most 10 new app identifiers a week. Snowlight uses one, and the live card and the widgets one each,
  the same ones every time.
- After you update the iPhone to a new iOS, it may need pairing again (step 3), and Xcode may
  need an update from the App Store.
- Your free team (Xcode's name for what signs the app) is saved only on the Mac, in a file
  named Local.xcconfig that is never uploaded. Nothing of yours goes into the public code.
- To do it without the lead: double-click open.command in the ios folder on the Mac. (The
  first time, if the Mac says it cannot open it, Control-click open.command, choose Open,
  then click Open.) Xcode opens; choose your iPhone at the top of the window and press the
  Run button (the triangle). Never pick a team in Xcode's Signing & Capabilities yourself:
  open.command sets it for you.
- To remove the app, press and hold its icon, then tap Remove App.
