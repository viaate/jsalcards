/**
 * The words of accounts and the admin view: the part of src/copy.ts that
 * loads with the account controls (src/ui/account/) and the admin view
 * (src/admin/), never with the page's first script. The same rules hold here
 * as there, and `npm run lint:copy` reads this file as the site's copy
 * (scripts/check-copy.mjs COPY_MODULES). Names and emails people type are
 * theirs, shown as typed; every fixed word is here.
 */

import { format } from './copy-format.ts';
import { stateOfId } from './text/school-names.ts';

/** Recursively freezes an object graph so no string can be changed at runtime. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as Record<PropertyKey, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

export const accountCopy = /* @__PURE__ */ deepFreeze({
  control: {
    /** The top right of the strip, signed out. */
    signedOut: 'Sign up or log in',
  },
  sheet: {
    signup: 'Sign up',
    login: 'Log in',
    close: 'Close',
    name: 'Name',
    email: 'Email',
    /** Log in takes a username, an email, or the admin’s name. */
    loginField: 'Username or email',
    username: 'Username',
    usernameHint: '3 to 20 letters, numbers or underscores. Other people can see it.',
    usernameFree: 'That username is free.',
    checking: 'Checking…',
    password: 'Password',
    over13: 'I am 13 or older',
    ageNote: 'Accounts are for people 13 and older.',
    privacy:
      'Your account keeps your name, email, username and saved schools. Your password never leaves this device. You can delete your account at any time in your settings.',
    createAccount: 'Create account',
    working: 'One moment…',
    toLogin: 'Have an account? Log in',
    toSignup: 'New here? Sign up',
    passwordHint: 'At least 8 characters.',
  },
  /** The view that asks for a username before anything else. */
  username: {
    title: 'Pick a username',
    renamedTitle: 'Pick a new username',
    intro: 'Your account needs a username. Other people can see it.',
    renamed: 'Your username was changed. Pick a new one.',
    passwordNote: 'Enter your password once to finish setting up your account.',
    save: 'Save username',
    logout: 'Log out instead',
  },
  menu: {
    mySchools: 'My schools',
    settings: 'Settings',
    admin: 'Admin',
    logout: 'Log out',
  },
  schools: {
    title: 'My schools',
    empty: 'Open a school on the map and pin it. It shows here, on every device you log in on.',
    remove: 'Remove',
    pinned: 'Pinned',
    full: 'You can keep up to 5 schools. Remove one to add another.',
  },
  settings: {
    title: 'Settings',
    username: 'Username',
    name: 'Name',
    email: 'Email',
    password: 'Password',
    currentPassword: 'Current password',
    newPassword: 'New password',
    save: 'Save',
    saved: 'Saved',
    deleteTitle: 'Delete account',
    deleteButton: 'Delete account and saved schools',
    /** The row that opens the privacy text, and that text's own view. */
    privacyTitle: 'Privacy',
    back: 'Back to settings',
    privacy:
      'Your account keeps your name, your email, your username and join number, your saved schools, and when you signed up and last logged in. Your password never leaves this device: Snowlight keeps only scrambled keys made from it. You can delete your account at any time here, and its name and email go with it.',
    adminNote: 'The admin’s password is set in the repository’s secrets.',
  },
  errors: {
    bad_login: 'That username or email and password don’t match an account.',
    username_length: 'Use 3 to 20 letters, numbers or underscores.',
    username_chars: 'Use only letters, numbers and underscores.',
    username_digits: 'Use at least one letter.',
    username_underscores: 'Start and end with a letter or number, with one underscore at a time.',
    username_reserved: 'That username is reserved. Choose another.',
    username_blocked: 'That username isn’t allowed. Choose another.',
    username_taken: 'Someone already has that username.',
    username_set: 'Your username is already set.',
    needs_rekey: 'Enter your password to finish.',
    email_taken: 'An account already uses that email.',
    too_many: 'Too many tries. Wait 15 minutes, then try again.',
    /** Sign up's own limits: an hour for one address, a day for a network. */
    too_many_signups: 'Too many tries from this network. Try again later.',
    /** Changing the account's email: 5 tries a day. */
    too_many_emails: 'Too many tries to change your email. Try again tomorrow.',
    bad_email: 'Enter an email address.',
    bad_name: 'Enter a name of 1 to 40 characters, without < or >.',
    password_short: 'Use at least 8 characters.',
    password_long: 'Use at most 128 characters.',
    password_common: 'That password is too common. Choose another.',
    over13_required: 'Accounts are for people 13 and older.',
    wrong_password: 'That password isn’t right.',
    network: 'Snowlight can’t be reached right now. Check your connection and try again.',
    server: 'Something went wrong. Try again.',
    signed_out: 'You were logged out. Log in again.',
  },
});

/**
 * The three chances the admin view compares, by the only names a person reads there (their data
 * keeps the keys A, B and C): Snowlight, our chance as the site serves it by default; the
 * competitor; and the test version, our chance with the test step. The test version can be on the
 * site too, in single states, so a sentence calls Snowlight “the site’s usual chance”, never “the
 * chance the site shows”. In a sentence the other two are “the competitor” and “the test version”.
 */
const SNOWLIGHT = 'Snowlight';
const COMPETITOR = 'Competitor';
const TEST = 'Snowlight test';
const NAMES = `${SNOWLIGHT}: the site’s usual chance. ${COMPETITOR}: the competitor’s formula. ${TEST}: the test version of our chance.`;

export const adminCopy = /* @__PURE__ */ deepFreeze({
  title: 'Admin',
  back: 'Back to the map',
  tabs: {
    overview: 'Overview',
    statuses: 'Statuses',
    users: 'Users',
    moderation: 'Moderation',
    audit: 'Audit',
    sources: 'Lists',
    competitor: 'Competitor',
    winning: 'Who’s winning',
    early: 'How early',
  },
  overview: {
    accounts: 'Accounts',
    total: 'All accounts',
    newDay: 'New in the last day',
    newWeek: 'New in the last week',
    activeWeek: 'Logged in this week',
    disabled: 'Disabled',
    chances: 'Chances',
    made: 'Made',
    age: 'Age',
    today: 'Districts at 50% or more today',
    tomorrow: 'Districts at 50% or more tomorrow',
    top: 'Highest chances',
    /** The list's first column; the others are headed by their days' dates. */
    district: 'District',
    /** The list's second day when it is not a school day (`no_threat`: no school anywhere that day). */
    noThreat: 'No school',
    closings: 'Closings file',
    manual: 'Manual statuses on now',
    busyNetworks: 'Networks with 5 or more sign-ups in a day this week',
    runs: 'Latest runs',
    issues: 'Open watchdog issues',
    none: 'None',
    unread: 'Not readable right now.',
    limited: 'GitHub is limiting reads from this network. Try again in a few minutes.',
    refresh: 'Refresh',
    loading: 'Reading…',
  },
  workflows: {
    predict: 'Chances',
    liveIngest: 'Closings',
    api: 'Accounts service',
    ci: 'Checks',
    preview: 'Site',
  },
  runs: {
    success: 'Passed',
    failure: 'Failed',
    cancelled: 'Cancelled',
    skipped: 'Skipped',
    running: 'Running',
    queued: 'Queued',
    other: 'Finished',
    never: 'No runs yet',
  },
  statuses: {
    find: 'Find a school or district',
    published: 'On the map now',
    nothing: 'No status',
    chance: 'Chance today',
    set: 'Set a status',
    scope: 'For',
    district: 'The whole district',
    school: 'This school only',
    status: 'Status',
    closed: 'Closed',
    delayed: 'Delayed',
    earlyDismissal: 'Early dismissal',
    open: 'Open',
    minutes: 'Minutes late',
    time: 'Dismissal time',
    days: 'Days, in its own time zone',
    today: 'Today',
    tomorrow: 'Tomorrow',
    both: 'Today and tomorrow',
    replaces: 'Saving replaces its manual status, days and all.',
    note: 'Note, only admins see it',
    save: 'Set status',
    active: 'Manual statuses',
    noneActive: 'No manual statuses are on.',
    clear: 'Clear',
    waiting: 'Waiting to publish',
    onMap: 'On the map',
    shadowed: 'Each school has its own status',
    pickAgain: 'The school’s date has changed. Pick its days again.',
    noZone: 'Its time zone is not readable right now, so a status cannot be set for it yet.',
    expired: 'Ended',
    pickFirst: 'Find a school or district first.',
  },
  users: {
    search: 'Find by name, username or email',
    name: 'Name',
    username: 'Username',
    noUsername: 'Not picked yet',
    renamePending: 'Picks a new one at next sign-in',
    rename: 'Rename',
    renameTo: 'New username, or empty for a player number',
    renameSave: 'Rename',
    renameCancel: 'Cancel',
    renameBlock: 'Also block this word for everyone',
    renameBlocked:
      'Renamed. Their old name is now blocked for everyone, with any letters or numbers around it.',
    renameTooShort: 'Renamed. Their old name is too short to block as a word.',
    renameFull: 'Renamed. Their old name is not blocked: you have 50 words of that kind.',
    email: 'Email',
    created: 'Joined',
    lastLogin: 'Last login',
    schools: 'Saved schools',
    state: 'State',
    active: 'Active',
    disabled: 'Disabled',
    reset: 'Reset password',
    disable: 'Disable',
    enable: 'Enable',
    delete: 'Delete',
    confirmDelete: 'Delete for good',
    temporary: 'Temporary password, shown once. Give it to them and ask them to change it:',
    none: 'No accounts match.',
    more: 'Next page',
    less: 'Previous page',
    adminRow: 'Admin',
  },
  moderation: {
    intro:
      'The built-in list blocks slurs, sexual words, hate, self-harm and drug terms, and their spellings with numbers, repeats, underscores or backwards. Add your own here; they apply at once.',
    builtIn: 'Built-in list',
    term: 'Word or part of a word',
    kind: 'Match',
    substring: 'Anywhere in a name',
    token: 'Only as a whole word',
    raw: 'A number code anywhere',
    allow: 'Always allowed',
    full: 'You have 50 words of this kind. Remove one to add another.',
    add: 'Add',
    added: 'Your words',
    none: 'No words added yet.',
    remove: 'Remove',
    scanning: 'Checking every username…',
    caught: 'Usernames it catches',
    caughtAll: 'Usernames the lists catch now',
    noneCaught: 'No username matches.',
    scanAll: 'Check every username',
    rename: 'Rename to a player number',
    renamed: 'Renamed',
  },
  audit: {
    when: 'When',
    who: 'Who',
    what: 'What',
    target: 'Target',
    none: 'Nothing logged yet.',
    deletedUser: 'Deleted user',
  },
  sources: {
    none: 'Nothing is stored yet.',
    noneLit: 'Nothing lit.',
    asOf: 'From the publish at',
    shadow: 'Shadow publish. These statuses are not on the public map.',
    later: 'The map was published again at',
    laterNote: 'This list is from the earlier publish, not what the map shows now.',
    writing: 'This day is being written. Open the tab again in a minute.',
    unreadable: 'This day could not be read.',
    school: 'School or district',
    status: 'Status',
    source: 'List',
    read: 'Row posted',
    seen: 'Last read',
    present: 'On the list',
    posted: 'Posted by',
    contributing: 'Every list',
    yes: 'Yes',
    no: 'No',
  },
  competitor: {
    intro:
      'Snowlight, the site’s usual chance, beside the competitor’s formula, scored on the same school days against what the districts did. A lower score is better. Days many districts take off as planned are left out of both boards since launch, with any closing on them: December 18 to January 3, the Monday to Wednesday of the November holiday week, and six one-day holidays a year from October to April.',
    live: 'Since launch, every closing',
    live_winter: 'Since launch, winter weather',
    backtest: 'Past winters, the archive’s chance',
    set: 'Which days',
    /** What each board counts, in the line under the buttons. */
    counts: {
      live_winter:
        'Winter weather: a closing or delay counts only on a day with a winter alert or snow or ice in the forecast, beside every day that stayed open. This is what a weather forecast can call.',
      live: 'Every closing: a closing or delay counts on any school day the boards score, also with no winter weather in the forecast. A closing listed for another reason, such as a flood or a power cut, counts neither way, but most lists give no reason, so some closings here follow a flood, a storm or fog, which no weather forecast can see.',
      backtest:
        'Past winters: the archive’s own chance, not the site’s usual chance, on the storm mornings the archive read.',
    },
    ahead: 'Ahead',
    ours: SNOWLIGHT,
    theirs: COMPETITOR,
    even: 'Even',
    unclear: 'Not clear',
    unclearOurs: 'Ahead: Snowlight scores lower, but the 95% range holds 0',
    unclearTheirs: 'Ahead: the competitor scores lower, but the 95% range holds 0',
    gap: 'Brier gap, Snowlight less the competitor',
    range: '95% range over days',
    relative: 'Snowlight against the competitor',
    scores: 'Scores',
    unit: 'Counted by',
    units: {
      school_day: 'School-days',
      zip_day: 'ZIP code days',
      district_day: 'District days',
      school_day_any: 'School-days, a closing or a delay',
    },
    brier: 'Brier score',
    logLoss: 'Log loss',
    auc: 'Ranking, area under the curve',
    caught: 'Closings caught at 50%',
    precision: 'Calls at 50% that closed',
    falseAlarms: 'Calls at 50% that stayed open',
    mean: 'Mean chance',
    /** The scores table's rows as score.py counts them (score.calls: a call is a chance of 50% or more). */
    rowsRule:
      'Each day is scored once per issue: the evening before, at 10 PM ET (11 PM ET while clocks are on daylight time), and the morning of, at 6 AM ET (7 AM ET on daylight time), with each side’s chance as it stood then, so a closing can count at both. Closings caught at 50%: of the closings, the share whose chance was 50% or more. Calls at 50% that closed: of the chances of 50% or more, the share whose day closed. Calls at 50% that stayed open: those whose day did not close, counted in the unit picked. Ranking: of every closing paired with a day that stayed open, the share where the closing had the higher chance, ties counting half. Brier score: the mean squared gap between each chance and what happened. Log loss: the same gap, read so that a confident miss costs far more.',
    weight: 'Schools',
    rows: 'Rows',
    days: 'Days',
    closed: 'Closed',
    closedShare: 'Share closed',
    split: 'Split by',
    splits: {
      season: 'Winter',
      issue: 'When it was asked',
      region: 'Region',
      state: 'State',
      month: 'Month',
      alert: 'Winter alert',
      storm: 'Storm hours',
    },
    groups: {
      evening: 'Evening before',
      morning: 'Morning of',
      alert: 'Winter alert',
      no_alert: 'No winter alert',
      storm: 'Storm hours forecast',
      calm: 'No storm hours',
      other: 'Other',
      northeast: 'Northeast',
      upper_midwest: 'Upper midwest',
      ohio_valley: 'Ohio valley',
      southeast: 'Southeast',
      northern_rockies: 'Northern mountains and plains',
      south: 'South',
      southwest: 'Southwest',
      northwest: 'Northwest',
      west: 'West',
    },
    group: 'Group',
    calibration: {
      school_day: 'Calibration, school-days',
      zip_day: 'Calibration, ZIP code days',
      district_day: 'Calibration, district days',
      school_day_any: 'Calibration, school-days, a closing or a delay',
    },
    noClosings: 'No closings',
    thin: 'Thin fit',
    folds:
      'Each past winter is scored by a fit on the winters before it only. A thin fit had fewer than 1,000 labeled district days to learn from, so its scores say more about that than about Snowlight.',
    trained: 'Fit on',
    archiveRule:
      'Far more closed on those mornings than in a usual winter. A closing that names no reason counts where either side saw winter weather that day, as on the winter board. Snowlight here is the walk-forward chain alone: on an alert day it gives the archive’s own closing rate for that kind of day, while the site’s usual chance starts from its class level and then follows the forecast. Only the boards since launch score that chance.',
    chance: 'Chance',
    bands: 'The competitor’s bands',
    band: 'Number shown',
    bandNames: {
      no_school: '87 and up',
      possible_no_school: '75 to 86',
      delay_likely: '55 to 74',
      little_or_none: 'Under 55',
    },
    noSchool: 'No school',
    delayed: 'Delayed',
    daily: 'Day by day',
    day: 'Day',
    issue: 'Asked',
    zips: 'ZIP codes',
    zipsAhead: 'ZIP codes where each side is ahead',
    theirsMost: 'Where the competitor gains most',
    gains: 'The competitor’s biggest wins, ZIP code days',
    worstOurs: 'Snowlight’s worst misses',
    worstTheirs: 'The competitor’s worst misses',
    zip: 'ZIP code',
    state: 'State',
    yes: 'Yes',
    no: 'No',
    none: 'Nothing scored yet.',
    unread: 'Not readable right now.',
    loading: 'Reading…',
    refresh: 'Refresh',
    scored: 'Scored',
    /** The fair board (FairBoard.svelte), above the boards it is read against. */
    fair: {
      title: 'Who is better: the fair board',
      legend: NAMES,
      trust:
        'For who is better, trust this board. The boards below count right, and so does the live leaderboard, but the days they count were picked by how they ended.',
      why: 'The boards below take every closing and delay a list shows, but an open day only for a district the map has shown on two days or more. So nearly every closing is in, most quiet days are out, and a side that says higher chances looks better there. This board picks the districts before each day: those on a station’s list in past winters, or shown on the map on an earlier day in the six weeks or so before. From Jan 4, 2027, a list that carries the district must also have been read that morning. Then a closing, a delay and a quiet day all count alike.',
      sets: {
        trial: 'All three on the same rows: the districts the test version has a chance for',
        winter:
          'More days, without the test version: the districts with a winter alert or snow or ice in the forecast',
      },
      compared: 'Compared',
      verdict: 'Better',
      gap: 'Brier gap, the first less the second (below 0: the first scores lower)',
      range: '90% range over storms',
      few: 'Too few storms to say',
      unclear: 'No clear winner',
      measure: 'Measure',
      order: 'Closings ranked right within a day',
      calls25: 'Calls at 25% that closed',
      calls50: 'Calls at 50% that closed',
      choice: 'How the districts are picked',
      choices: {
        fair: 'This board: a past list, or shown before',
        lists: 'Past lists only',
        every: 'Every district, a quiet one read as open',
        board: 'As the boards below pick them',
      },
      limits:
        'A district picked here that no list showed counts as open. If some of them closed with no list saying so, every side looks too high here, and most of all the side with the highest chances.',
      rule: 'This board moves no chance by itself. The rule that turns the test version on was locked before it and still reads days picked the old way. So since Dec 23, 2026, the test version goes on only when this board agrees too, and it goes off again when this board shows it behind.',
    },
    trial: {
      title: 'The test version beside the site’s usual chance',
      legend: NAMES,
      a: SNOWLIGHT,
      b: COMPETITOR,
      c: TEST,
      // The rule and the board's rows stop at the checked-through day; the where block's measures
      // say they count every finished day, past it too (where.share).
      intro: `Scored on every finished school day with a winter alert since the test began, up to the checked-through day, each chance on the same rows. This section moves no chance. The test version goes on the public site only when its switch is on and every check holds, and only in the states that pass. ${SNOWLIGHT}: since Dec 22, 2026, a winter advisory day starts at 25%, from 10%, and a storm warning day at 57%, from 45%. ${TEST}: still on the old starts, as it was fitted on them. Earlier days keep the chance we showed then.`,
      ruleRows: 'Every active district with an outcome',
      boardRows: 'The board’s own rows',
      measure: 'Measure',
      verdict: 'Verdict',
      verdicts: {
        pass: 'Ahead',
        block: 'Not ahead',
        neutral: 'No calls either side',
      },
      measures: {
        auc: 'Ranking, area under the curve',
        brier: 'Brier score',
        ece: 'Calibration error',
        prec50: 'Calls at 50% that closed',
        fa_at_a_recall: 'False alarms when catching as many closings as Snowlight',
        prec90: 'Calls at 90% or more that closed',
        prec99: 'Calls at 99% or more that closed',
        log_loss: 'Log loss',
      },
      calls50: 'Calls at 50%, schools',
      calls90: 'Calls at 90% or more, schools',
      calls99: 'Calls at 99% or more, schools',
      gain: 'Brier gain, Snowlight’s score less the test version’s',
      stormRange: '90% range over storms',
      dayRange: '90% range over days',
      missouri: 'Missouri',
      moRows: 'Missouri rows',
      closingStorms: 'Closing storms',
      closedDistrictDays: 'Closed district days',
      moClosingStorms: 'Missouri closing storms',
      last6: 'The newest 6 closing storms',
      rows: 'Rows',
      rule: 'The rule',
      rules: {
        closing_storms: 'Closing storms',
        closed_district_days: 'Closed district days',
        mo_closing_storms: 'Missouri closing storms',
        measures: 'The test version ahead on all 8 measures',
        gain_storms: 'Brier gain over storms: the 90% range above 0',
        gain_days: 'Brier gain over days: the 90% range above 0',
        missouri: 'Missouri: the test version’s score no worse',
        last6: 'The newest 6 closing storms: the test version’s score no worse',
      },
      met: 'Met',
      notMet: 'Not met',
      /** A rule line with nothing counted yet (a count of 0, or none measured): no verdict. */
      nothingYet: 'Nothing counted yet',
      /** A gain's range over storms with scored rows in one storm alone: a range needs two. */
      oneStorm: 'One storm counted: a range needs two',
      /** A gain's range over days with scored rows on one day alone. */
      oneDay: 'One day counted: a range needs two',
      need: 'Needs',
      now: 'Now',
      blocks: 'Not ahead on',
      noBlock: 'None',
      /**
       * Whether the test version is on the public site, said only where the switch file and the
       * newest issue agree (competitor.ts testOn). It is on in the states that pass alone.
       */
      site: {
        on: 'On',
        off: 'Off',
        unknown: 'Can’t tell',
        label: 'The test version on the public site',
        labelOn: 'The test version on the public site, in the states that pass its checks',
        /**
         * Under "Off" while the rule decides, is not met and the switch's newest entry is not a
         * switch back: off is where every test starts, so it names no side as ahead. The rule is
         * earned over the whole country's rows (stage 3 serves the test version on a part of it):
         * the where block between this tile and the rule states where it goes state by state and
         * shows the rule's measures on those states, and neither decides the switch, so the label
         * names the rule's whole country, not a place below.
         */
        labelDefault:
          'The test version on the public site, until the rule is met over the whole country',
      },
      /** Why the page can't tell: what the switch file says, then what the newest issue showed. */
      unsure: {
        switchOn: 'The switch is on.',
        switchOff: 'The switch is off.',
        switchUnread: 'The switch file does not read right now.',
        showedTest: 'The newest issue showed the test version.',
        showedUsual: 'The newest issue showed the site’s usual chance only.',
        noRecord: 'There is no record of what the newest issue showed.',
        /** The score run wrote nothing of it: an older scoreboard, or a switch file unread. */
        notSaid: 'This run did not say what the newest issue showed.',
        /** The kill switch is off, whatever the switch file and the newest issue say. */
        killed: 'The kill switch now keeps the test version off.',
      },
      /** The switch's last change; before any, the test's start, or its last fresh start. */
      since: {
        changed: 'The switch last changed',
        began: 'The test began',
        fresh: 'The test started fresh',
      },
      /**
       * While the switch is on. The rule was met at the switch, and its lines are worked out again
       * on every run (each row on what its file showed), so a line can read "Not met" while it is
       * on. The switch goes off only by the job's revert, on a new checked-through day, or by a
       * fresh start (trial_switch.advance).
       */
      ruleMet:
        'The rule was met when the switch went on. The switch goes off on a new checked-through day where the test version’s score over the newest 6 closing storms is worse than the score of the site’s usual chance, on the rule’s rows or on the fair board’s. It also goes off when the rule, the test version or the winter changes.',
      /** The second key: the fair board's word on a switch the rule decides (trial_switch.py). */
      key: {
        title: 'The second key: the fair board',
        intro:
          'Since Dec 23, 2026, the switch goes on only when the fair board shows the test version ahead too, on the days after Dec 22, when the site’s usual chance last changed. This key can only hold the test version back.',
        storms: 'Closing storms on the fair board',
        gain: 'Brier gain over the fair board’s storms: the 90% range above 0',
        unscored: 'The fair board could not be scored this run, so it does not agree.',
        heldBack: 'The rule is met, the fair board does not agree yet. Nothing switches.',
        notNow:
          'The rule was met and is not now, and the fair board had not agreed. Nothing switches.',
        since: 'Held back since',
      },
      servingWhy: 'Why the newest issue showed the site’s usual chance only',
      /** Why a pass, or one state in it, kept the usual chance (trial-words.ts reads the lines). */
      reasons: {
        switchOff: 'The switch was off',
        noSwitch: 'There was no switch file',
        otherRule: 'The switch file was of another rule',
        otherVersion: 'The switch file was of another test version',
        otherWinter: 'The switch file was of another winter',
        neverChecked: 'The switch file named no checked day',
        switchUnread: 'The switch file did not read',
        killed: 'The kill switch kept the test version off',
        notPublishing: 'Publishing was not on',
        stepFailed: 'A step of the test version failed in that run',
        notLoaded: 'The test version did not load',
        fitsUnread: 'The file of this winter’s fits did not read',
        noFit: 'No fit from this winter yet',
        noStateDays: 'The fit counted no alert days by state',
        late: 'The forecast the test version reads was not ready in time',
        noForecast: 'The forecast the test version reads was missing',
        otherDistricts: 'The list of districts had just changed',
        checkFailed: 'The check of which states pass failed',
        noState: 'No state had enough alert days and districts yet',
        nonePass: 'No state with enough alert days passed its checks',
        together: 'Taken together, the states that pass would have too many closings a winter',
        tooBig: 'The file with the test version was too big',
        notBuilt: 'The file with the test version was not built',
        noCount: 'The fit counted no effective district days',
        noDays: 'No district’s usual count of alert days is known',
        notChecked: 'Not checked in that run',
        notJudged: 'It could not be checked, as numbers were missing',
        usualFails: 'It could not be checked, as the site’s usual chance failed its own check',
        usualOff: 'It could not be checked, as the site’s usual chance was not at its usual levels',
        noDistrict: 'No district here can take the test version',
        other: 'A reason this page has no words for',
      },
      parity: {
        title: 'Parity: the test version made twice',
        intro:
          'The score job makes the test version’s chances again from what each pass wrote down, and every one must be the same. The test version goes on the public site only while at least 4 issues of the last 10 school days are compared, and the newest 10 of those have no fault.',
        day: 'Day',
        issue: 'Issue',
        verdict: 'Verdict',
        faults: 'Faults',
        causes: 'Explained by',
        none: 'No pass record yet.',
        verdicts: {
          compared: 'Compared',
          fault: 'Fault',
          explained: 'Explained',
          unchecked: 'Not checked',
          not_ready: 'Not ready',
          none: 'No record',
        },
        /** What the score job says explains an issue it did not compare. */
        because: {
          version: 'Another test version',
          otherFile: 'The record was of another file',
          notMade: 'The pass made no test version for that file',
          unread: 'The record did not read',
          forecast: 'The forecast could not be read again',
          other: 'Another reason',
        },
      },
      history: 'Switches',
      noHistory: 'No switch yet.',
      actions: {
        switch: 'The switch went on',
        revert: 'The switch went off again',
        dropped: 'A switch held back is dropped for this winter',
        fresh: 'Started fresh, with the switch off',
        other: 'Another change of the switch',
      },
      checked: 'Checked through',
      notChecked: 'Not checked yet.',
      held: 'Held this run: a file of the test version did not read.',
      gaveUp: 'Days given up',
      killSwitch: 'Kill switch',
      killAuto: 'Auto: the rule decides',
      killOff: 'Off: the site’s usual chance only',
      failed: 'The test version’s numbers do not read right now.',
      none: 'No finished storm day yet.',
      /**
       * The newest issue whose record lists the states: it can be an older one than the newest, so
       * the titles do not say "newest", and the line under them has its day.
       */
      where: {
        titleWould: 'Where the test version would have been shown',
        titleServes: 'Where the test version was shown',
        intro:
          'The test version can be shown only in a state with enough alert days and districts behind its key, a key no higher than the bound, and its own check passing. Every other district keeps the site’s usual chance.',
        state: 'State',
        active: 'Active districts',
        kept: 'Kept on the site’s usual chance',
        keptWould: 'Would be kept on the site’s usual chance',
        inside: 'Kept there inside a state that showed the test version',
        insideWould: 'Kept there inside a state that would have shown the test version',
        days: 'Alert days',
        neff: 'Effective district days',
        key: 'Key',
        why: 'Why',
        would: 'Would have shown it',
        serves: 'Showed it',
        // Every finished day, past the checked-through day where the intro's rule stops too.
        share: 'The rule’s measures in the states that would have shown it, on every finished day',
        shareServes: 'The rule’s measures in the states that showed it, on every finished day',
        rows: 'Their rows',
        rowShare: 'Their share of the rows',
        schoolShare: 'Their share of the schools',
        noShareWould: 'No scored row yet in a state that would have shown the test version.',
        noShareServes: 'No scored row yet in a state that showed the test version.',
        moved:
          'Rows of the newest 6 closing storms made with the switch on that the test version moved',
        movedStorms: 'Storms with a moved row',
        differ:
          'Rows of the newest 6 closing storms made with the switch off where the test version is not the site’s usual chance',
        differStorms: 'Storms with such a row',
      },
    },
  },
  winning: {
    title: 'Who’s winning (live)',
    legend: NAMES,
    intro:
      'Live only: every finished school day since live scoring began, each chance scored on the same rows against what the districts did, by the board’s own truth. Never the past winters or any training rows. It updates on every score run. Snowlight: since Dec 22, 2026, a winter advisory day starts at 25%, from 10%, and a storm warning day at 57%, from 45%. Earlier days keep the chance we showed then.',
    fair: 'These rows take nearly every closing and few of the quiet days, so a side that says higher chances looks better here. For who is better, read the fair board, at the top of the tab beside this one.',
    a: SNOWLIGHT,
    b: COMPETITOR,
    c: TEST,
    comparisons: {
      ab: 'On the live board’s rows',
      ac: 'On the test version’s rows, since the test began',
      abc: 'On the live board’s rows the test version has a chance for',
    },
    period: 'Days',
    presets: {
      last7: 'Last 7 days',
      last30: 'Last 30 days',
      thisMonth: 'This month',
      lastMonth: 'Last month',
      thisWinter: 'This winter',
      all: 'All live',
      custom: 'From and to',
    },
    from: 'From',
    to: 'To',
    issue: 'Asked',
    issues: {
      both: 'Both',
      evening: 'Evening before',
      morning: 'Morning of',
    },
    unit: 'Counted by',
    units: {
      school_day: 'School-days',
      district_day: 'District days',
    },
    shown: 'Table and breakdown',
    empty: 'No finished live days in this period.',
    none: 'No rows of these in this period.',
    noClosings: 'No closings',
    noClosingsWhy: 'Nothing closed in these rows, so no one can be called ahead.',
    even: 'Even',
    evenWhy: 'Brier score: a tie for the lowest',
    close: 'Too close to call',
    rangeHolds: 'The 90% range holds 0',
    rangeAbove: 'The 90% range is above 0',
    noRange: 'One finished day: no range yet',
    gap: 'Brier gap, the next less the lowest',
    range: '90% range over days',
    brier: 'Brier score',
    measures: 'The 8 measures',
    measure: 'Measure',
    rows: 'Rows',
    closed: 'Closed',
    days: 'Days',
    calls50: 'Calls at 50%',
    calls90: 'Calls at 90% or more',
    calls99: 'Calls at 99% or more',
    wins: 'Measures won',
    breakdown: 'By period',
    buckets: {
      day: 'By day',
      week: 'By week',
      month: 'By month',
    },
    bucketNames: {
      day: 'Day',
      week: 'Week',
      month: 'Month',
    },
    ahead: 'Ahead',
    winsOf: 'Wins of 8',
    sortBy: 'Sort by',
    scored: 'Scored',
    loading: 'Reading…',
    unread: 'Not readable right now.',
    refresh: 'Refresh',
  },
  /** How early (live): how far ahead each chance rose before a closing (docs/competitor.md). */
  early: {
    title: 'How early (live)',
    legend: NAMES,
    intro:
      'Live only: every finished school day since live scoring began. Each district counts once a day: closed (no school) or open (open or delayed), by the board’s own truth. Each chance as it stood at set times before 7 AM on the district’s own clock.',
    whenA:
      'Snowlight: every pass we published, since Oct 20, 2026. Our file takes on a day a few minutes after midnight PT the day before, about 28 hours ahead of 7 AM in ET and just under 31 in PT, so no district has a number 31 hours ahead, except in PT on the Monday after the clocks go back.',
    whenBC: `${COMPETITOR} · ${TEST}: made twice a school day only, at 10 PM ET and 6 AM ET (11 PM ET and 7 AM ET on daylight time), so neither has a number 15 hours ahead or more. 10 hours ahead, only CT, MT and PT have one, and on daylight time only MT and PT. ${TEST}: since the test began.`,
    board:
      'Who’s winning can hold days this tab does not: it keeps days it counted under an earlier truth, which the board’s current truth gives no rows.',
    rows: 'Rows',
    comparisons: {
      a: `${SNOWLIGHT} alone`,
      ab: `${SNOWLIGHT} · ${COMPETITOR}`,
      ac: `${SNOWLIGHT} · ${TEST}`,
      abc: `${SNOWLIGHT} · ${COMPETITOR} · ${TEST}`,
    },
    comparisonsWhy: {
      a: `${SNOWLIGHT} alone: every district-day it has a number for at that time.`,
      ab: `${SNOWLIGHT} · ${COMPETITOR}: the district-days both have a number for at that time.`,
      ac: `${SNOWLIGHT} · ${TEST}: the district-days both have a number for at that time.`,
      abc: `${SNOWLIGHT} · ${COMPETITOR} · ${TEST}: the district-days all three have a number for at that time.`,
    },
    leads: {
      '31': '31 h, 12 AM the day before',
      '24': '24 h, 7 AM the day before',
      '15': '15 h, 4 PM the day before',
      '10': '10 h, 9 PM the day before',
      '1': '1 h, 6 AM',
    },
    closingsTitle: 'Closings: each chance ahead of 7 AM',
    passes:
      'Snowlight: a pass publishes a few minutes after its hour, so each row is the chance just before the pass of that hour. On the Monday after the clocks change, 31 h is 11 PM on Saturday in March and 1 AM on Sunday in November, except where clocks stay the same.',
    openTitle: 'Open days: the share at or above',
    brierTitle: 'Brier score on the same rows: lower is better',
    firstTitle: 'First reached: hours ahead of 7 AM',
    firstWhy: `${COMPETITOR} · ${TEST}: only their two times count, 9 to 12 hours ahead or 1 to 4, and on daylight time 8 to 11 or 0 to 3.`,
    ahead: 'Ahead',
    chance: 'Chance',
    median: 'Median',
    atLeast: {
      '10': '10% or more',
      '25': '25% or more',
      '50': '50% or more',
    },
    threshold: 'Reached',
    medianHours: 'Median hours ahead',
    never: 'Never',
    closings: 'Closings',
    openDays: 'Open days',
    days: 'Days',
    noNumber: 'No number this far ahead',
    empty: 'No finished live days in this period.',
    counted: 'Counted',
    loading: 'Reading…',
    unread: 'Not readable right now.',
    refresh: 'Refresh',
  },
  errors: {
    forbidden: 'This view is for the admin.',
    failed: 'That didn’t work. Try again.',
  },
});

/** "Account menu for Sam": the signed-in control, for a screen reader. */
function menuLabel(name: string): string {
  return `Account menu for ${name}`;
}

/** The first word of a name, for the strip: "Sam" of "Sam Rivera". */
function firstName(name: string): string {
  const first = name.trim().split(/\s+/u)[0] ?? '';
  return first.length > 0 ? first : name;
}

/** "Open Lincoln Elementary": a saved school's button. */
function openSchool(name: string): string {
  return `Open ${name}`;
}

/** "Remove Lincoln Elementary": a saved school's remove button, for a screen reader. */
function removeSchool(name: string): string {
  return `Remove ${name}`;
}

/** "Delayed 120 minutes", "Early dismissal at 13:30", for a manual status row. */
function manualStatus(status: string, minutes: number | null, at: string | null): string {
  switch (status) {
    case 'closed':
      return 'Closed';
    case 'delayed':
      return minutes === null ? 'Delayed' : `Delayed ${format.number(minutes)} minutes`;
    case 'early_dismissal':
      return at === null ? 'Early dismissal' : `Early dismissal at ${at}`;
    case 'open':
      return 'Open';
    default:
      throw new RangeError(`copy: no manual status ${status}`);
  }
}

/** "District 3904378", "School 390437801234": a manual status's target by id. */
function target(scope: string, id: string): string {
  return `${scope === 'district' ? 'District' : 'School'} ${id}`;
}

/** The USPS code of the state a public school's or district's id names ("KS"); '' for a private school's. */
function stateOf(id: string): string {
  return stateOfId(id) ?? '';
}

/** "Page 2 of 5". */
function page(n: number, of: number): string {
  return `Page ${format.number(n)} of ${format.number(Math.max(1, of))}`;
}

/** An age in words: "4 min", "3 h", "2 d". */
function age(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${format.number(minutes)} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${format.number(hours)} h`;
  return `${format.number(Math.round(hours / 24))} d`;
}

/** "Delete the account for sam@example.com?" */
function confirmDelete(who: string): string {
  return `Delete the account for ${who}?`;
}

/** An instant in the viewer's time zone: "5:42 PM" today, else "Mon, Oct 19, 5:42 PM". */
function when(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) throw new RangeError('copy: not an instant');
  let zone = 'UTC';
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // UTC stands in.
  }
  const time = format.time(at, zone);
  const local = format.localDay(at, zone);
  return local === format.localDay(now, zone) ? time : `${format.day(local)}, ${time}`;
}

/** "Tue, Oct 20": one of a manual status's days, a local date. */
function listedDay(localDate: string): string {
  return format.day(localDate);
}

/** "Tue, Jan 16, 2024": a scored day of the Competitor tab, whose past winters span years. */
function scoredDay(localDate: string): string {
  return format.replayDay(localDate);
}

/** "203.0.113.0/24: 7 sign-ups on Tue, Oct 20": a network that made many accounts in one UTC day. */
function busyNetwork(network: string, count: number, utcDate: string): string {
  return `${network}: ${format.number(count)} sign-ups on ${format.day(utcDate)}`;
}

/**
 * "Today (Tue, Oct 20)": a day the form offers, with its date in the school's zone, or a count of
 * the chances' day with the date the file gives it.
 */
function dayChoice(label: string, localDate: string): string {
  return `${label} (${format.day(localDate)})`;
}

/** "Today and tomorrow (Wed, Oct 21 and Thu, Oct 22)": both days, with their dates. */
function bothChoice(label: string, today: string, tomorrow: string): string {
  return `${label} (${format.day(today)} and ${format.day(tomorrow)})`;
}

/**
 * "Sorted by Thu, Dec 10. …": the order of the highest chances, by the file's first day, and why
 * the site can show a school the second.
 */
function topNote(localDate: string): string {
  return `Sorted by ${format.day(localDate)}. From 3:30 PM on a school’s own clock, the map shows its next day.`;
}

/** A chance as a whole percent: "72%". */
function percent(p: number): string {
  return `${format.number(Math.round(p * 100))}%`;
}

/** A Brier score or log loss to four places: "0.0612". */
function score(n: number): string {
  return n.toFixed(4);
}

/** A gap between two scores, signed: "-0.0123", "+0.0040". */
function signedScore(n: number): string {
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(4)}`;
}

/** "−0.0210 to −0.0040": a range of gaps. */
function scoreRange(low: number, high: number): string {
  return `${signedScore(low)} to ${signedScore(high)}`;
}

/** A state's key in the test version's fit, signed to two places: "+0.50", "−2.51". */
function signedKey(n: number): string {
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)}`;
}

/** A count to one place: "24.6". */
function tenths(n: number): string {
  return n.toFixed(1);
}

/** A share as a percent to one place: "12.5%". */
function share(p: number): string {
  return `${(p * 100).toFixed(1)}%`;
}

/** "Snowlight 12.5% lower", "Snowlight 3.0% higher", "Even": our Brier score against the competitor’s. */
function relative(gap: number): string {
  if (Math.abs(gap) < 0.0005) return 'Even';
  return `${SNOWLIGHT} ${(Math.abs(gap) * 100).toFixed(1)}% ${gap > 0 ? 'lower' : 'higher'}`;
}

/** A state under the alert days it needs: "2 alert days so far, and it takes 3". */
function alertDays(days: number, need: number): string {
  return `${format.number(days)} alert ${days === 1 ? 'day' : 'days'} so far, and it takes ${format.number(need)}`;
}

/** A state under the effective district days it needs: "14.2 effective district days so far, …". */
function effectiveDays(count: number, need: number): string {
  return `${tenths(count)} effective district days so far, and it takes ${format.number(need)}`;
}

/** "Its key of +1.24 is over the bound of +1.00". */
function keyOver(key: number, bound: number): string {
  return `Its key of ${signedKey(key)} is over the bound of ${signedKey(bound)}`;
}

/** The days a state's check counts closings on, by the pipeline's name of the check. */
const CHECKED_ON = {
  advisory_mean: 'on advisory days',
  advisory_p99: 'on advisory days in the districts that close most',
  advisory_warning_mean: 'on advisory and warning days',
} as const;

export type CheckedOn = keyof typeof CHECKED_ON;

/** A state's failed check: "Too many closings a winter on advisory days: 1.19, …". */
function tooMany(on: CheckedOn, closings: number, most: number, usual: number): string {
  return `Too many closings a winter ${CHECKED_ON[on]}: ${closings.toFixed(2)}, where the most allowed is ${format.number(most)} and the site’s usual chance has ${usual.toFixed(2)}`;
}

/** "Every district would be off more than 6 days a winter". */
function allOver(days: number): string {
  return `Every district would be off more than ${format.number(days)} days a winter`;
}

/** "The switch file was checked through Thu, Dec 17, 2026 only, more than 3 school days before". */
function switchStale(through: string, days: number): string {
  return `The switch file was checked through ${scoredDay(through)} only, more than ${format.number(days)} school days before`;
}

/** "2 faults in the newest 10 compared issues, the last on Thu, Jan 7, 2027". */
function parityFaults(faults: number, issues: number, last: string): string {
  return `${format.number(faults)} ${faults === 1 ? 'fault' : 'faults'} in the newest ${format.number(issues)} compared issues, the last on ${scoredDay(last)}`;
}

/** "Only 3 compared issues". */
function parityFew(issues: number): string {
  return `Only ${format.number(issues)} compared ${issues === 1 ? 'issue' : 'issues'}`;
}

/** "Competitor ahead": the chance with the lower Brier score, the range wholly above 0. */
function ahead(name: string): string {
  return `${name} ahead`;
}

/** "Brier score: Competitor lower": the chance with the lower Brier score. */
function lower(name: string): string {
  return `Brier score: ${name} lower`;
}

/** "Wins 5 of 8 measures". */
function winsOf8(n: number): string {
  return `Wins ${format.number(n)} of 8 measures`;
}

/** "14.6 h": hours ahead, to the tenth. */
function hours(n: number): string {
  return `${n.toFixed(1)} h`;
}

/** "Dec 1 to Dec 18, 2026": the days a count covers, or one day. */
function daySpan(first: string, last: string): string {
  return format.span(first, last);
}

/** "14 school days, Dec 1 to Dec 18, 2026": how many days a number comes from, and which. */
function daysFrom(n: number, first: string, last: string): string {
  return `${format.number(n)} school ${n === 1 ? 'day' : 'days'}, ${format.span(first, last)}`;
}

/** "460 closings · 1,712 open days": the district-days a period holds. */
function districtDays(closings: number, open: number): string {
  return `${format.number(closings)} ${closings === 1 ? 'closing' : 'closings'} · ${format.number(open)} open ${open === 1 ? 'day' : 'days'}`;
}

/** "66 closings". */
function closingsCount(n: number): string {
  return `${format.number(n)} ${n === 1 ? 'closing' : 'closings'}`;
}

/** "3 district-days left out: no known time zone". */
function noZone(n: number): string {
  return `${format.number(n)} ${n === 1 ? 'district-day' : 'district-days'} left out: no known time zone`;
}

/** "December 2026": a month of the leaderboard (YYYY-MM), read from the month itself. */
function monthName(key: string): string {
  return format.dateTimeFormat('monthYear', 'UTC').format(format.parseLocalDate(`${key}-01`));
}

/** "Dec 7 to Dec 13, 2026": a week of the leaderboard, Monday to Sunday. */
function weekName(monday: string, sunday: string): string {
  return format.span(monday, sunday);
}

/** "3 accounts". */
function accounts(n: number): string {
  return `${format.number(n)} ${n === 1 ? 'account' : 'accounts'}`;
}

/** What an audit entry did, in words. */
function action(code: string): string {
  const words: Record<string, string> = {
    admin_login: 'Admin logged in',
    set_status: 'Set a status',
    clear_status: 'Cleared a status',
    reset_password: 'Reset a password',
    disable_user: 'Disabled an account',
    enable_user: 'Enabled an account',
    delete_user: 'Deleted an account',
    rename_user: 'Renamed an account',
    add_term: 'Added a blocked word',
    remove_term: 'Removed a blocked word',
    rename_friend: 'Changed a name in a friends group',
    delete_friend: 'Removed a person from a friends group',
    delete_friend_group: 'Deleted a friends group',
  };
  return words[code] ?? 'Other change';
}

/** A join number as its box shows it: "#0042". */
function joinNumber(n: number): string {
  return `#${String(n).padStart(4, '0')}`;
}

/** "frosty_fox, number 42": a username and its box, for a screen reader. */
function userTag(username: string, n: number | null): string {
  return n === null ? username : `${username}, number ${format.number(n)}`;
}

/** "3 usernames checked". */
function scanned(n: number): string {
  return `${format.number(n)} ${n === 1 ? 'username' : 'usernames'} checked`;
}

/** "69 of 107": the calls that closed, of all made. */
function rightOf(right: number, made: number): string {
  return `${format.number(right)} of ${format.number(made)}`;
}

/** "Competitor is better": only where the fair board names one. */
function better(name: string): string {
  return `${name} is better`;
}

/** What the fair board rests on: its storms with a closing, and how many it needs. */
function fairStorms(closed: number, closing: number, each: number, need: number): string {
  const storms = `${format.number(closed)} ${closed === 1 ? 'storm' : 'storms'} with a closing`;
  return `Rests on ${storms}. ${format.number(closing)} of them had ${format.number(each)} or more closings among these districts, each district counted once a day. No side is called better before ${format.number(need)} storms like that.`;
}

/** The fair board's rows with an unknown outcome: a line taken down in the day, or one that
 * covered only some of the schools. */
function fairLeftOut(dark: number, part: number): string {
  const rows = dark + part;
  return `${format.number(rows)} more ${rows === 1 ? 'row is' : 'rows are'} left out, as what the district did is not known: its line was taken down before 9:30 (${format.number(dark)}) or covered only some of its schools (${format.number(part)}).`;
}

/** How many of the fair board's days score the usual chance as it is now. */
function fairChanged(changed: string, after: number, days: number): string {
  const since = after === 0 ? 'None' : format.number(after);
  return `The site’s usual chance on alert days changed on ${scoredDay(changed)}. ${since} of the ${format.number(days)} days here ${after === 1 || after === 0 ? 'is' : 'are'} from after that, and the earlier ones score the chance we showed then.`;
}

export const accountFormat = /* @__PURE__ */ deepFreeze({
  joinNumber,
  userTag,
  scanned,
  menuLabel,
  firstName,
  openSchool,
  removeSchool,
  manualStatus,
  target,
  stateOf,
  page,
  age,
  confirmDelete,
  accounts,
  action,
  percent,
  when,
  listedDay,
  scoredDay,
  dayChoice,
  bothChoice,
  topNote,
  busyNetwork,
  number: (n: number): string => format.number(n),
  score,
  signedScore,
  scoreRange,
  signedKey,
  tenths,
  share,
  relative,
  alertDays,
  effectiveDays,
  keyOver,
  tooMany,
  allOver,
  switchStale,
  parityFaults,
  parityFew,
  ahead,
  lower,
  winsOf8,
  monthName,
  weekName,
  hours,
  daySpan,
  daysFrom,
  districtDays,
  closingsCount,
  noZone,
  rightOf,
  better,
  fairStorms,
  fairLeftOut,
  fairChanged,
});

export type AccountCopy = typeof accountCopy;
export type AccountErrorCode = keyof AccountCopy['errors'];
