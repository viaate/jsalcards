# Snowlight on your iPhone

This puts the Snowlight app on your own iPhone from your Mac mini. It costs nothing and needs
no developer account: only your own Apple ID, the free one you already have. Nothing to buy,
nothing to sign up for.

## What you do once

1. **Get Xcode.** On the Mac, open the App Store, search for Xcode and click Get. It is large,
   so let it finish. Then open Xcode once. If it asks to install more parts, click Install and
   keep iOS ticked; if it shows a licence, click Agree. When its welcome window shows, you can
   close it.
2. **Sign in to Xcode with your Apple ID.** In Xcode, choose Xcode > Settings from the menu at
   the top left of the screen, then click Accounts. Click the + at the bottom left, choose
   Apple ID and sign in. When your name shows with "Personal Team" beside it, close the
   window. Your password goes only into Apple's own window: the script never sees it, never
   asks for it and never keeps it.
3. **Plug the iPhone into the Mac** with its cable and unlock the phone. When the phone asks
   "Trust This Computer?", tap Trust and enter the phone's passcode.
4. **Turn on Developer Mode.** On the iPhone, open Settings > Privacy & Security, scroll to
   the bottom, tap Developer Mode, turn it on and tap Restart. After the phone restarts,
   unlock it, tap Turn On when it asks and enter the passcode. (The Developer Mode switch
   only shows after step 3.)
5. **Tell the lead it is ready**, and leave the phone plugged in and unlocked. The lead runs
   the script on the Mac. The first time takes about ten minutes; later times a few.

If something is missing, the script stops and says in one sentence what to tap or click.
Do that, then tell the lead to run it again.

## The first time only

- If the Mac shows a box asking to let "codesign" use a key in your keychain, type the Mac's
  login password and click Always Allow.
- If the phone says the developer is not trusted when you open the app, open Settings >
  General > VPN & Device Management, tap your Apple ID under Developer App, tap Trust, then
  Trust again. Then tap the Snowlight icon.

## Every 7 days

An app put on a phone with a free Apple ID stops opening after 7 days. That is Apple's rule
for free accounts, not a fault. To renew it, plug the phone in, unlock it and ask the lead to
run the script again. The choices you made in the app stay.

## Good to know

- Today the app is its plain first version: its tabs, with no real closings or chances yet.
  Those come in a later step.
- Apple lets a free Apple ID keep at most three apps like this on one phone at a time, and
  make at most 10 new app identifiers a week. Snowlight uses one, the same one every time.
- Your free team (Xcode's name for what signs the app) is saved only on the Mac, in a file
  named Local.xcconfig that is never uploaded. Nothing of yours goes into the public code.
- To do it without the lead: double-click open.command in the ios folder on the Mac. Xcode
  opens; choose your iPhone at the top of the window and press the Run button (the
  triangle). Leave Signing & Capabilities as they are.
- To remove the app, press and hold its icon, then tap Remove App.
