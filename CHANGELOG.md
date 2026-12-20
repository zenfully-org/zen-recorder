# Changelog

What changed for the person recording, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the versions are those of
`package.json`. Entries written before the project's public issue tracker opened name no issue;
later ones end with the issue or pull request of the change. [CONTRIBUTING.md](CONTRIBUTING.md)
says how an entry is written and how a release is made.

## Unreleased

The entries of the next release are files in [`changes/`](changes/), one per change, so that two
pull requests never edit the same lines here. `pnpm changelog` prints them as this section will
read, and the release writes them here under its version.

## 0.6.15 - 2026-12-20

### Fixed

- On Google Meet, recordings and their notes are named after the meeting again: a meeting called "Weekly sync" was saved as "Meet - Weekly sync", where Meet titles its tab that way, as it now does in Chrome. (#429)

## 0.6.14 - 2026-12-19

### Fixed

- When the browser loses the microphone during a call (Chrome does when its sound system stops), the status card and the popup now say it is disconnected: they said "Not detected yet", as if none had been found. (#426)

## 0.6.13 - 2026-12-19

### Fixed

- In Chrome, a recording whose save a policy of the browser blocks (a Chrome a company manages can
  forbid every download) now says so in the popup, the meeting tab's error message and Diagnostics,
  and to ask whoever manages the browser to allow downloads, then press Retry save: they showed only
  `download interrupted: FILE_BLOCKED`. (#424)

## 0.6.12 - 2026-12-18

### Fixed

- In Chrome, a recording no longer stops storing, with Stop stuck on "Stopping" and no file saved,
  when the browser's graphics process restarts mid-call (after a graphics driver update or reset,
  for one): the video stands still for a few seconds and the recording goes on in the same file,
  its sound throughout. (#422)

## 0.6.11 - 2026-12-18

### Fixed

- In Chrome, the card of Zen Recorder in `chrome://extensions` no longer lists the warnings a
  recording notices and handles, such as a busy machine lowering the video's frame rate or a tab whose
  sound has not started yet, as if the extension had failed. They stay in Diagnostics. (#416)
- In Chrome, **Show file** in the popup opens the download folder for a recording whose file was
  moved, renamed or deleted, and says that the file is no longer where it was saved, with the path it
  had. It did nothing before, once Chrome had noticed the file was gone. (#417)

## 0.6.10 - 2026-12-17

### Fixed

- In Chrome, a recording whose save was cut short by Chrome stopping the extension's background (a
  crash of its process) is saved within about half a minute. Before, with no meeting tab open, the
  file waited until something started the background again: the popup, a meeting, or Chrome's next
  start. (#413)
- In Chrome, reloading or updating Zen Recorder while a meeting tab is open no longer leaves an
  "Extension context invalidated" error per tab on its card in `chrome://extensions`, and the status
  card of the old version now cleans up after itself in the page. (#414)

## 0.6.9 - 2026-12-17

### Fixed

- Under a contrast theme (Windows' contrast themes, or the browser's setting to override the page's
  colors), the switches on the Settings page show whether they are on. Before, on and off looked the
  same. (#409)
- With a large font size in the browser's settings, the popup shows the meeting's title and a
  recording's state whole, moving what no longer fits to the next line. Before, the title could
  shrink to one letter and the state to none. (#410)
- A screen reader names each setting on the Settings page, and reads its hint. Before, it announced
  only "switch, on" or a menu's value, without saying which setting. A click on a setting's name
  now reaches its control too. (#411)

## 0.6.8 - 2026-12-17

### Fixed

- An extension that changes the microphone or a shared screen on a meeting page, such as noise
  suppression or a virtual background, keeps working with Zen Recorder installed. Before, one that
  hooked the browser's `getUserMedia` or `getDisplayMedia` after Zen Recorder did was never called.
  (#407)

## 0.6.7 - 2026-12-17

### Fixed

- In Chrome, the meeting notes name a time zone that was renamed by its current name, such as
  `Asia/Kolkata` rather than `Asia/Calcutta`, as in Firefox (#400)
- In Chrome, a recording keeps going once you free space after the disk filled up, and is saved
  whole; until now nothing recorded after the disk filled was saved (#401)

## 0.6.6 - 2026-12-17

### Fixed

- In a split view, the keyboard shortcut starts or stops the recording of the meeting shown beside
  the tab you are typing in, in Chrome and Firefox (#398)

## 0.6.5 - 2026-12-16

### Fixed

- In Chrome, the popup no longer cuts off its right side in a very narrow window: its buttons move
  below the heading instead (#396)

## 0.6.4 - 2026-12-16

### Fixed

- In Chrome on Linux, the popup's heading "Zen Recorder" no longer breaks onto two lines. The popup
  is a little wider in every browser, so long meeting titles are cut later (#391)
- In Chrome, a meeting tab in the background no longer records its video at one frame a second once
  the call has been quiet for about 30 seconds (#393)

## 0.6.3 - 2026-12-16

### Fixed

- In Chrome, a meeting page you come back to with Back records again. Chrome can keep a page in its
  back/forward cache, and a recording started in a page restored from it stored nothing and was never
  saved. Google Meet, Zoom and Microsoft Teams keep their meeting pages out of that cache today, so
  this guards against a change on their side (#379)
- A download subfolder written as a folder in your home, such as `~/Recordings`, made every save fail
  in Firefox and in Chrome. A `~` at either end of the subfolder or the file name now goes, so such a
  setting saves into `Recordings` inside the download folder. Chrome also refused a subfolder ending
  in a `.{…}` extension and a name with a Unicode noncharacter; both are cleaned now too (#380)
- In Chrome, a recording no longer drops out of the toolbar button and the popup when Chrome
  prepares another page of the meeting's site in the same tab, as it can while you type that site's
  address there. The button lost its recording mark, the popup showed the prepared page instead, and
  neither the popup's Stop nor the keyboard shortcut reached the recording until it ended. The file
  itself was saved (#384)
- In Chrome, the keyboard shortcut now starts and stops a recording, as `Alt+Shift+S`.
  `Alt+Shift+R` is Chrome's own shortcut for Reading mode on Windows and Linux, so Chrome never gave
  it to Zen Recorder: pressing it recorded nothing. A Chrome install picks up the new shortcut when
  it updates, unless you set one yourself in `chrome://extensions/shortcuts`. Firefox keeps
  `Alt+Shift+R` (#386)

## 0.6.2 - 2026-12-15

### Fixed

- In Chrome, the sound of a tab you present ("Also share tab audio") on Google Meet, Zoom or
  Microsoft Teams is in the recording while you present, as the others hear it. Before, the recording
  had everyone's audio and your microphone but not the sound you presented. The sound of a whole
  screen or a window stays out, since it holds the meeting's own sound, and Diagnostics say so (#365)

## 0.6.1 - 2026-12-15

### Fixed

- After the browser was busy for a few seconds, a recording could get seconds of silence nobody
  heard, and lose as much of the sound right before a Pause. For a moment after a busy spell Firefox
  reports the sound's clock late, and the recorder took that for the sound standing still (#335)
- In Google Chrome set to ask where to save each file, a recording whose Save dialog was closed says so
  in the popup, beside Retry save, instead of only "download interrupted: USER_CANCELED"; the Chrome
  install steps say that this setting asks for every recording and its notes, and that turning it off
  saves them on their own (#337)
- A meeting tab that was already open when you installed Zen Recorder, turned it on or gave it access
  to the site no longer looks ready to record. Zen Recorder could not hear that call, and Record saved
  the video with no sound. The status card, the popup and the toolbar button now say the tab needs a
  reload, and nothing records there until it has one (#338)
- A meeting tab opened while Zen Recorder could not use its site now shows its status card once you
  give the site back, in Chrome's site access, Firefox's add-on permissions or the popup's **Grant
  access**: the card says to reload the tab, and the call records after the reload. Before, that tab
  showed nothing, and nothing recorded in it until you reloaded it (#341)
- In Chrome, closing a meeting tab right after its recording's last moments could stop Zen Recorder
  altogether: Chrome ended the extension, that recording was not saved, and no meeting recorded
  again until Chrome was restarted. Zen Recorder now builds the file in a way Chrome accepts, and
  the recording is saved (#343)
- On Google Meet, your own video is recorded again after you stop presenting your screen. Before,
  the recording showed your initials in its place for the rest of the meeting, updated once a
  second (#344)
- A recording that was running when the browser was killed or closed is saved, marked recovered,
  about a minute after its last moment when the browser starts again within seconds. Before, it
  waited for some later start of Zen Recorder, minutes or a whole browser session later (#346)
- In Chrome, the Options page no longer says that video needs a setting called resistFingerprinting
  left off: that setting is Firefox's, and Chrome has none like it (#350)
- In Chrome on Linux without an emoji font, the popup showed an empty box where it marks a recording
  with video and the number of video tiles being recorded. Both marks are now icons of their own and
  show in every browser (#351)
- In Chrome, a recording no longer gets a short silence, 20 ms to a quarter second, right after its
  sound starts (#353)
- In Chrome, turning the extension off and on again during a recording no longer loses the rest of
  the meeting: the meeting tab gets its status card back and the recording saves as one whole file
  (#354)
- When the browser cannot write into its download folder (a file has the subfolder's name, or the
  browser may not write there), the failed save says so in the meeting tab, the popup and
  Diagnostics, and says to fix the folder and press Retry save, instead of only "download
  interrupted: FILE_FAILED" or "An unexpected error occurred" (#355)
- In Chrome, a Google Meet call shown in a picture-in-picture window (Meet's "Open
  picture-in-picture", or the window Chrome opens when you switch tabs) records its video instead of
  "No video tiles", and a call moved there while you wait alone starts recording once someone joins
  (#360)
- In Chrome, unmuting a meeting tab you muted with the browser's own control (its speaker icon or
  "Mute site") no longer loses about a second of the recording's audio, everyone's and your
  microphone's, right after the unmute (#361)

## 0.6.0 - 2026-12-11

### Added

- Zen Recorder runs in Google Chrome 147 or later too, on Google Meet, Zoom and Microsoft Teams. Each
  release on GitHub carries `zen-recorder-<version>-chrome.zip`, which Chrome loads from a folder
  (`chrome://extensions`, Developer mode, Load unpacked). It is not in the Chrome Web Store, and
  Chrome does not update it by itself: unzip a new version over the same folder and reload it (#330)

### Fixed

- Zoom Events sessions you watch in the browser record, like any Zoom meeting: the recording and its
  notes are named after the session. Before, Zen Recorder did not look inside the frame where Zoom
  Events shows the session, so nothing recorded there, not even on Record, and nothing said why (#327)
- On Google Meet, a recording no longer starts while you are alone in the call. Meet shows its people
  count a moment after the call screen, and until then Zen Recorder went by the call's audio
  connections, which Meet opens before anyone joins (#331)

## 0.5.7 - 2026-12-03

### Added

- When Teams shows its microphone button in a state Zen Recorder does not know, Zen Recorder records
  your microphone rather than risk losing your voice, and the Diagnostics log says so in one line
  (#320)

### Fixed

- Microsoft Teams calls in Teams' new web layout record your microphone again once you unmute. Zen
  Recorder read Teams' "microphone on" as muted, so a call joined muted was recorded without your
  voice to its end, while the others were heard (#320)

## 0.5.6 - 2026-12-03

### Added

- A Microsoft Teams call whose screen Zen Recorder does not know yet, because Teams redrew it, still
  records, by the call's sound and video. The notes then leave out who was in the call, and the
  Diagnostics log says so in one line, which tells us what to learn in a bug report (#318)

### Fixed

- Microsoft Teams calls in Teams' new web layout, where the call's buttons sit at the top of the
  window, record again, with the number of people and your microphone's mute. Before, Zen Recorder
  saw no call there: nothing recorded, not even on Record, and nothing said why. The file name and
  the notes also leave out the unread count Teams now puts in front of the tab's title (#318)

## 0.5.5 - 2026-11-06

### Fixed

- A recording with video whose sound does not start, because Firefox can play no sound (no speakers
  or headphones it can use, or a sound system that is stuck), now says so within 5 seconds: the
  status card shows "No audio" beside "Recording" and tells you to check the computer's sound output
  and reload the tab, a message says it once, the popup and the toolbar button say the same, and
  Diagnostics have a line. The words go once the sound starts. Before, everything said "Recording"
  and the file came out as video alone (#294)

## 0.5.4 - 2026-11-05

### Changed

- Meeting notes are written in format 2.0 of `zen-recorder/meeting-notes`: `media` can now be
  `"video"`, a file with video and no audio. Nothing else in the format changed, and files of 1.x
  read the same; a tool that checks the version should accept 2.0. (#288)

### Fixed

- The meeting notes say what the recording's file holds. A recording with video that stopped within
  its first second could save the video alone or the audio alone, and so could one made while
  Firefox could play no sound (it saved video alone). Before, their notes said "video and audio";
  now they say "video only, no audio" or "audio only". (#288)

## 0.5.3 - 2026-11-05

### Fixed

- On a meeting service's page that shows no meeting, such as its home page or the page after you left
  a call, the popup no longer offers Record now, and `Alt+Shift+R` records nothing. Before, either one
  started a recording that stopped within a second and saved a file a fraction of a second long, with
  its notes. Diagnostics now say why nothing started (#275)

## 0.5.2 - 2026-10-28

### Added

- In a call at an address Zen Recorder does not know yet, as when a service moves its meetings, the
  status card no longer looks ready while nothing records: it says "Not recording" and "Unknown
  address", offers no Record, and tells you to check for an update; the popup and the toolbar
  button say the same, and Diagnostics name the address's shape, never the address (#265)

## 0.5.1 - 2026-10-27

### Fixed

- Google Meet calls are recorded again when Meet opens them at its newer address,
  `meet.google.com/meet/…`, and their files and notes are named after the meeting, without the
  "Meet:" that Meet puts before the meeting's name in the tab's title there. Before, Zen Recorder did
  not see a meeting on those pages and recorded nothing, neither on its own nor with Record. (#264)

## 0.5.0 - 2026-10-14

### Added

- Meeting notes say why each recording started (by itself, by Record, or again after a failure),
  why a file has no video, and which file of the same meeting it continues and how long after it.
  The timeline says when you paused and resumed, when your microphone was muted, when the meeting
  tab was in the background, when the title changed, when the call's connection dropped for more
  than 2 seconds and came back, when Zen Recorder was reloaded during the recording, when the video
  failed, and when the recorder stopped restarting a recording that kept failing. (#31)
- Meeting notes list who was in the call, you first, and when each person joined and left, at their
  positions in the recording. The meeting pages show only the people on screen, so the notes name
  who came or went only when the page shows everyone in the call, and otherwise say how many people
  are in the call. Someone who drops out and is back within 10 seconds did not leave. They also say
  when someone shared a screen and who, where the meeting page shows who shares (Zoom, Microsoft
  Teams), and when you shared your own screen from the meeting tab, on every service. On Zoom and
  Microsoft Teams, which show your microphone, a mute of more than a second (push-to-talk) is in the
  timeline, and Zoom's few seconds of "audio not joined" while it reconnects are not. The timeline
  lists its rows in the order they happened in the recording. (#33)
- The toolbar button shows **!** on amber while a meeting tab cannot record as it should, whichever
  tab is in front: its video stopped, or nothing records, because the tab holds as much as it can of
  a recording that could not be saved yet (a full disk), or because the recorder gave up after an
  encoder failed four times in a row. Its tooltip says what is wrong. Before, the badge said REC as
  if all were well, or went blank. (#121)

### Changed

- Zen Recorder has its own icon: a white speech bubble with a red record dot on a dark blue tile, in
  the toolbar, in the add-ons manager and on the "Meeting recording saved" notification. Before, it
  was a red disc on a dark square, which looked like any record button. (#25)

### Fixed

- On Zoom, a recording keeps its frame rate after a moment when the meeting page froze while the
  recorder took a picture of Zoom's video (Firefox makes the page wait up to 10 seconds for the
  worker that paints it). Before, the video dropped to 5 frames a second for a minute or more
  afterwards, and a worker stuck that long froze the page again at once instead of 5 seconds later.
  (#40)
- The Options page names the default way to start a recording by what it waits for: "once someone
  else is in the call". Before, it read "when the first other participant's audio arrives", although
  someone who joins muted, and so sends no audio, starts the recording too. (#161)
- Where the recorder takes the call's audio without an audio worklet (a browser without one, or a
  Microsoft Teams page that stayed open while the extension updated), Pause, Resume and Stop now
  take effect in the audio where you pressed them. Before, the recording kept up to a third of a
  second of audio after a Pause or a Stop and lost up to as much after a Resume, and the meeting
  notes placed the stop up to 0.34 s before the end of the file. (#190)
- An update or a reload of the extension in the moment a recording or its meeting notes were being
  saved no longer saves them a second time. Before, the folder could end up with `X.webm` and
  `X(1).webm`, or with two copies of the notes, and the copy took the numbered name the next
  recording's notes were meant to use: `X(1).webm` got its notes as `X(1)(1).md`. (#199)
- While a meeting tab records, the toolbar button's badge shows a white dot, ●, on red. Before, it
  said REC, which Firefox's badge is too narrow for: it showed "RE" and part of a C. (#200)

## 0.4.0 - 2026-10-10

### Added

- When the recording cannot be saved because the disk is full, the meeting tab says so in an
  error message next to its status card, while the call goes on, so you can free some space in
  time. It says so once, and again only if saving worked in between. Before, only the
  Diagnostics log knew, and the status card looked fine until the video stopped a few minutes
  later. (#3)
- After an outage that stopped the video (the meeting page held as much as it could, for example
  while the disk was full), the video comes back once Zen Recorder has saved what the page held
  and keeps up again, in a new file. Before, the rest of the meeting was recorded as audio only.
  (#5)
- Zen Recorder is on Firefox Add-ons (addons.mozilla.org): open its page and click **Add to
  Firefox**. It installs in Firefox and the browsers built on it, Zen included, without changing a
  pref. Each version is also on GitHub Releases, the same file signed by Mozilla, and Zen Recorder
  updates itself from addons.mozilla.org however you installed it. (#24)
- Every saved recording gets its meeting notes: a Markdown file with the same name next to it
  (`Weekly sync.md` beside `Weekly sync.webm`). It says what the meeting was (its service, title,
  link and date), when the recording started and stopped and why, and how long it is, each event at
  its position in the recording, in a documented format an AI assistant can read. Settings →
  **Meeting notes** turns the file off, or leaves the participants' names out. (#30)
- The popup says it too when a meeting tab records audio only, or nothing, because the page holds
  as much as it can of a recording that could not be saved yet: its card for that meeting shows
  **Audio only** or **Waiting for space** with the same sentence as the status card, and says
  "Not recording" instead of "Saving…" while nothing records. So you see it also with the status
  card turned off. (#77)
- The Options page shows the version and says that Zen Recorder is an independent project, not
  affiliated with Zen Browser.
- Zen Recorder is open source, under the MIT licence.

### Changed

- On Microsoft Teams, the recording's audio is read off the page's main thread, as on Google Meet
  and Zoom: a busy Teams page has less to do, and a pause or a stop takes effect where you pressed
  it rather than up to a third of a second later. Before, Teams' security policy kept Zen Recorder
  from loading its audio worklet there. (#43)
- The add-on has a new id, `zen-recorder@zenfully-org.github.io`, which names the project.
  Firefox treats it as a different add-on: it does not update the old one into it, and nothing
  the old one kept carries over. Move to it once, by hand:
  1. Let every recording finish and save. In the popup, no recording may still be "recording" or
     "finalizing", and a "failed" or "interrupted" one you want gets **Retry save** first.
     Removing the old add-on deletes everything it had not saved to disk yet.
  2. Write down your settings (there is no export), and the keyboard shortcut if you changed it.
  3. Close the meeting tabs. The old recorder stays inside an open meeting tab until the tab
     reloads, and the new add-on cannot record that tab before then.
  4. `about:addons` → Zen Recorder → **Remove**.
  5. Install Zen Recorder from Firefox Add-ons (or the XPI of the GitHub Release), accept the site
     permissions (Meet, Zoom, Teams), and enter your settings again in **Settings**.

  Recordings already saved stay where they are (`Downloads/zen-recorder/` by default).
- The recording indicator on the meeting page no longer covers the meeting's own buttons. It is
  now a small status card on the right edge: a dot that says whether it records, and the time.
  Click it (or press Enter on it) for the microphone, the video and the Record, Pause, Resume and
  Stop buttons; click again or press Escape to close them. Drag it anywhere: Google Meet, Zoom and
  Microsoft Teams each remember where you left it, after a reload and in later meetings. The
  "saved" and error messages appear next to it. It never takes the keyboard focus from the
  meeting.
- Zen Recorder no longer asks for access to your browser tabs, so the install prompt no longer
  lists "Access browser tabs". It never used that access: the keyboard shortcut only asks the
  browser which tab is in front, and works as before. Updating to this version asks nothing.

### Removed

- The popup's **Play** button. It never opened the recording: the browser lets an add-on open a
  downloaded file only with a permission of its own, and only from the click itself. **Show
  file** shows the recording in its folder, where it opens with a double click. (#17)

### Fixed

- A recording keeps its last seconds when you close the meeting tab or the page navigates away.
  Before, the file ended up to 3 seconds before that moment, so most calls lost their goodbyes.
  With audio only (video switched off), the last seconds can still be missing. (#1)
- A recording that starts and stops within the second or so Zen Recorder takes to restart its
  background part (Firefox restarts it from time to time, and so does an update) is saved. Before,
  no file was saved, and Diagnostics said "no file is saved for recording …". (#2)
- When the meeting page holds as much as it can of a recording that could not be saved yet (a
  full disk for a few minutes), its status card says so until it is over: **Audio only** once
  the video stopped and the rest of the call is recorded as audio only, **Waiting for space**
  while nothing records at all, with the whole story in its details and a message next to it the
  first time. Before, the card went on looking like a normal recording, and said "Saving…" while
  nothing was saved or recorded; only the Diagnostics log said that the video had stopped. (#4)
- Stop and Pause end within a few seconds even while the meeting page is busy for a long time.
  Before, a page that ran long tasks fell behind on its audio for as long as it stayed busy, and
  Stop waited, with the status card on "Saving…", until it caught up, often until the page was
  idle again. Nothing was lost either way. (#6)
- Every frame of a saved video has a time of its own. Before, a few frames of most recordings had
  the same time as the frame before them, more often around a pause: ffmpeg reported "non
  monotonically increasing dts" when it read the file, and a player or video editor could drop
  such a frame or show it out of order. (#7)
- A Downloads subfolder named like `meetings.local` (ending in `.lnk`, `.local`, `.url`, `.scf`
  or `.desktop`) no longer makes every recording fail to save: the folder is created as
  `meetings_local`, because Firefox refuses such a folder name. (#8)
- A recording whose tab died while Zen Recorder could not mark it as interrupted (a full disk)
  no longer looks like a live recording in the popup. A minute after its last part arrived, it
  says "not saved yet (tab closed)" and offers **Retry save**, which saves it as `(recovered)`,
  and **Remove**. Before, it showed "recording" with no button until the add-on next started,
  which could be hours. **Remove** now says when a recording is not saved and what it recorded
  would be deleted. (#10)
- A recording whose tab was lost keeps `(recovered)` in its file name when its save is retried.
  The name says that the end of the meeting may be missing. Before, a retry from the popup after
  a failed save, or the save the add-on finished after it restarted, named it like a complete
  recording. (#11)
- The popup no longer offers **Retry save** for a recording Zen Recorder refused to save
  because nothing playable was recorded (no audio arrived, the start of the file was lost, or Stop
  came before the first sound or picture): a retry could only refuse again. It offers **Remove**.
  (#12)
- Diagnostics say when Zen Recorder could not send a meeting tab its settings, update the toolbar
  badge, or find the active tab for the keyboard shortcut. Before, these failures went unreported,
  so the log could not explain a tab that kept its old settings, a badge that did not change, or
  a shortcut that did nothing. (#13)
- The Diagnostics log keeps the meeting page's lines written while Zen Recorder's background was
  restarting (an update, or the browser suspending it), and lists every line at the time it was
  written. Before, those lines were missing, and they are often the ones a bug report needs.
  (#14)
- After the browser restarted, **Show file** could show another download instead of the
  recording, often the next recording, or fail with "Invalid download id". It now always looks
  for the recording's own file. The browser forgets its finished downloads when it restarts, so
  for a recording saved before, Show file opens the download folder and says where the file was
  saved. (#16)
- When **Show file**, **Retry save** or **Remove** fails, the popup says why under the
  recording, for example when the browser's download list no longer has the file. Before,
  nothing happened. (#17)
- When the popup's **Record now**, **Pause**, **Resume**, **Stop & save** or **Diagnostics**
  fails, the popup says why, for example when the meeting tab closed or reloaded just before the
  click, or when the browser refused to copy the log. Before, nothing happened. (#18)
- When the recording keeps failing (the browser's encoder broke four times in a row) and Zen
  Recorder stops starting it again, the status card says "Not recording" and "Recording failed",
  tells you once that Record tries again, and the popup says the same. Before, the card and the
  popup looked ready to record, and only the Diagnostics log said why nothing was recorded. (#19)
- The messages about a recording show only in the meeting tab that recorded it: "Recording
  saved", a save that failed, and the warning that little storage is left. Before, every other
  meeting tab that was not recording showed them too, about a meeting it never recorded. (#20)
- Alone in a Zoom or Microsoft Teams meeting, the status card and the popup say "Waiting for
  participants". Before, they said the recording was ready, though Zen Recorder rightly waited
  for someone else: Zoom and Teams play the meeting's audio from the moment you join, and the
  card and the popup counted that audio instead of the people. (#21)
- A meeting page's own scripts can no longer reach Zen Recorder through the page's window. Before,
  any script on the page could find the recording session there and stop it, and could change the
  settings of zod, the library Zen Recorder checks its messages with. (#22)
- Saved videos show the meeting's colours. Firefox converts the video's colours with one standard
  (BT.601) and labelled the file with another (BT.709), so players that follow the label showed
  strong colours shifted: a pure green came out about 15 % darker, and reds and magentas leaned
  orange and pink. Zen Recorder now labels the file with the standard Firefox uses. (#37)
- Where the meeting page shows one video over another, such as your own picture floating over
  the stage, the recording shows the same one on top. Before, it could show the one underneath
  instead, and on Microsoft Teams it picked one at random. (#38)
- On Zoom, the meeting page no longer freezes at every recorded frame while Zoom is busy, as it
  is right after you join. Taking a picture of Zoom's video makes the browser wait for Zoom, and
  each wait could last up to a second; in a test the page was frozen 6 seconds out of 8. When one
  picture takes that long, Zen Recorder now draws those participants as placeholders for a few
  seconds and tries again later, and Diagnostics say so. (#39)
- On Google Meet, a participant whose camera is off appears in the recording as their initials,
  where the page shows their tile. Before, their tile was left out, and alone in a call with your
  camera off the whole video said "No video tiles". (#42)
- A meeting tab closed while it records is saved at once under its own name, also on a busy
  computer. Before, the browser could lose the tab's last message on the way, and the recording
  was saved 10 seconds later as "(recovered)": whole, but named as if the tab had crashed. (#72)
- When the popup's **Grant access** or **Settings** fails, the popup says why, for example when
  the browser refused to ask for access to the meeting sites. Before, nothing happened. (#86)
- On Google Meet, a call where you are alone no longer starts recording by itself: recording
  starts once someone else joins, even muted with the camera off. Before, Zen Recorder counted
  the call's audio channels, which Meet opens as soon as you join, so a call nobody else had
  joined was recorded from the start. (#103)
- A meeting page's own scripts no longer see what Zen Recorder records: the recorder talks to the
  extension over a private channel instead of the page's window, so the page's listeners receive
  none of the recording, and a page script can no longer stop the recording by posting to it.
  (#131)
- A meeting page's own scripts can no longer read what the status card shows: whether it records,
  for how long, and what went wrong. (#132)
- A busy computer, or the clock of the audio device over a long meeting, no longer adds silence
  to the recording. Before, files grew longer than the meeting and the audio drifted away from
  the video.
- A meeting page no longer learns from its own security policy that Zen Recorder is there. Each
  time the page loaded, Zen Recorder tried once to run code built from a string, which Google Meet
  and Microsoft Teams refuse: their page saw the attempt, and Meet's policy reports such attempts
  to Google. On Zoom, which allows it, that code ran inside the meeting page. Zen Recorder now
  runs no code built from a string anywhere.
- A meeting tab that crashes while it records is saved as "(recovered)" about 10 seconds later,
  every time. Before, when the tab died just as its last seconds were being stored, the recording
  stayed "recording" until the add-on or the browser started again, and on a very slow disk the
  file could miss those seconds.
- A meeting title with invisible characters (the joiner inside some emoji, right-to-left marks,
  soft hyphens) no longer makes the save fail. A name the browser still refuses is saved as
  `YYYY-MM-DD_HH-mm_recording.webm`.
- A microphone the meeting page stopped (Teams' permission check, Zoom's microphone test) is no
  longer the one recorded. Before, your voice could be missing for the rest of the meeting.
- A part of a recording that cannot be stored (a full disk, for example) is sent again, and
  Diagnostics say so. Before, the recording stayed "recording" without a file or a log line.
- A recording has sound from its first moment. Zen Recorder now gets the browser's audio ready
  while you are in a meeting, once the meeting page may play sound (after you click in it, or
  while it uses your microphone). Before, the browser started its audio only when the recording
  began, and in a meeting page that was not playing sound yet, the first second or so of the
  recording was silent.
- A recording is saved even when the browser's storage refused its start for a moment (a nearly
  full disk). Before, no file was saved and the popup did not list the recording. When it still
  cannot be saved at its end, Diagnostics now say so.
- A recording that ends while the add-on restarts (an update or a reload just as you press Stop)
  is saved at once under its own name. Before, it stayed "recording" until the browser started
  again and was then saved as "(recovered)".
- A recording that stopped while Zen Recorder could not take it (a full disk, the add-on disabled)
  is saved whole even when the add-on restarts before it is back. Before, the restarted add-on
  saved it at once as "(recovered)", without the part the meeting page still held, and threw that
  part away when it arrived.
- A recording you paused stays paused when the encoder fails and the recording restarts: nothing
  is recorded until you press Resume. Before, the new file held what you had paused.
- A short recording no longer stays "finalizing" for 10 minutes and then shows as failed although
  its file was saved.
- An error of the audio encoder saves the file so far and goes on recording in a new file, as
  other encoder errors do. Before, it ended the recording as if you had pressed Stop, and
  automatic recording stayed off for the rest of the meeting.
- Closing the meeting tab, or a meeting page that navigates away (Zoom's Leave on a busy computer,
  OK on Zoom's "ended by the host" dialog), saves the recording within a second under its usual
  name. Before, it came about 10 seconds later named "(recovered)", and a call left just before
  the page went away was not saved until the add-on or the browser started again.
- On Zoom, a host alone in the meeting no longer starts recording when a guest knocks: recording
  starts once the guest is let in.
- Pause and Stop keep the audio up to the moment you press them, even when the meeting page is
  busy. Before, Stop could lose the last seconds, and Resume added silence for them.
- Pieces of a recording whose start never reached Zen Recorder no longer stay in the browser's
  storage for good. They cannot become a file, and they are now deleted a day after the last one
  arrived.
- Saving a long recording no longer holds up the next recording in the same tab.
- Stopping before anything was recorded no longer saves an unplayable file. No file is saved, and
  the popup and Diagnostics say that nothing was recorded.
- The popup shows the right size for a recording while it records, and for one whose save failed.
  Before, a piece of the recording that the browser stored slowly was counted twice, and pieces
  that arrived before the recording was announced were not counted.
- Two recordings that end at the same moment under the same name are both kept, the second with
  `(1)` in its name. Before, one of them, or both, could be lost.
- When a closed tab's recording cannot be recovered, Diagnostics say so and the other recordings
  are still recovered; the failed one is tried again at the next start.
- When the add-on cannot take a recording for minutes (a full disk, or the add-on disabled during
  a call), the meeting tab no longer fills its memory and no part of the recording is thrown away.
  Once the tab holds 64 MiB of it, about 3.5 minutes of video, the video stops and the rest of the
  call is recorded as audio only in a new file; both files are saved whole once the add-on is
  back, and Diagnostics say why. Before, the tab kept up to 400 parts (up to 400 MB with video),
  then threw the oldest away, leaving a hole in the file, or a file that does not play when the
  trouble began with the recording.
- When the video fails while the add-on cannot take the recording for a moment (it is restarting
  or updating, or the disk is full), the call goes on as audio only at once. Before, nothing was
  recorded until the add-on had taken the whole video recording, so that part of the call was in
  no file.
- While Zen Recorder cannot take the recording (a full disk, the add-on disabled or restarting), a
  recording that ends and starts again goes on at once in a new file: after an audio encoder
  error, Stop then Record, or a new meeting in the same tab. Before, nothing was recorded until
  Zen Recorder could take the recording again. The meeting page still holds at most 64 MiB of
  video recordings and 64 MiB of audio-only ones, now counted over all their files.

## 0.3.0 - 2026-10-01

### Added

- Zoom (the web client, "Join from browser") and Microsoft Teams (`teams.microsoft.com`,
  `teams.live.com`, `teams.cloud.microsoft`), next to Google Meet. Each service needs its site
  permission; the popup shows **Grant access** for one you have not allowed.
- The `{provider}` token for the file name, and the popup names the service of each recording.
- "video perf" lines in Diagnostics: what the video costs on this computer.

### Changed

- Video costs less: when the computer cannot keep up, the frame rate drops to 7.5 or 5 frames per
  second and comes back once the load allows; frames where nothing changed are skipped while the
  tab is in front, and Zoom's tiles are drawn several times faster.

## 0.2.0 - 2026-09-07

### Added

- Records Google Meet calls in Firefox and Zen: it starts once you are in the call and someone
  else is there, stops when you leave, and saves one seekable WebM file per meeting to
  `Downloads/zen-recorder/`. The file holds everyone's audio and your microphone, silent while you
  are muted in Meet.
- Video: the participants' tiles with their names and a shared screen, composited into one
  picture, also while the tab is in the background; audio only when the browser cannot encode
  video. Video can be turned off or set up in Options.
- Record, Pause, Resume and Stop by hand, from the overlay on the meeting page or the popup, also
  while you are alone in the call; `Alt+Shift+R` records and stops.
- A recording survives a closed tab, a crash or an update of the add-on mid-call: its pieces are
  kept in the browser while it runs, and a recording whose tab is gone is saved as "(recovered)".
- The popup lists the recent recordings and copies a Diagnostics log for bug reports.
