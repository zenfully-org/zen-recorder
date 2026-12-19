# Zen Recorder user guide

Everything Zen Recorder does, in more depth than the [README](../README.md). The README is the
short version: what it is, how to install it, what it records. This page is for when you want to
know exactly what happens: what the status card says, how files are named, what the meeting
notes hold, and what happens when something goes wrong.

- [Install and update](#install-and-update)
- [Recording a meeting](#recording-a-meeting): when it starts and stops, the status card, the
  toolbar popup, video, audio
- [Files](#files): where they go, their names, their size, playing them
- [Meeting notes](#meeting-notes)
- [When something goes wrong](#when-something-goes-wrong): a closed tab, a crash, an encoder
  failure, a full disk, an update mid-call, Diagnostics
- [Services](#services): Google Meet, Zoom, Microsoft Teams
- [Settings](#settings)
- [Privacy and storage](#privacy-and-storage)

## Install and update

Zen Recorder runs in Firefox 140 or later and in the browsers built on it (Zen, LibreWolf,
Floorp, Waterfox and others), and in Google Chrome 147 or later, on the desktop. Edge, Brave and
the other Chromium-based browsers are not supported, and neither is Firefox for Android.

### From Firefox Add-ons

1. Open [Zen Recorder on Firefox Add-ons](https://addons.mozilla.org/firefox/addon/zen-recorder/)
   and click **Add to Firefox**. Zen and the other Firefox-based browsers show the same button.
2. Accept the install prompt. It lists the sites the recorder works on (Google Meet, Zoom,
   Microsoft Teams); leave them all allowed.

### From GitHub Releases

Each release on GitHub carries the same signed add-on file as Firefox Add-ons, with the same
version: `zen-recorder-<version>.xpi`. Mozilla's add-on service checks and signs it, so it installs
in Firefox and in the browsers built on it.

1. Download `zen-recorder-<version>.xpi` from the
   [latest release](https://github.com/zenfully-org/zen-recorder/releases/latest).
2. Open the file in your browser: drag it onto a browser window, or open `about:addons`, click the
   gear icon and choose **Install Add-on From File…**.
3. Accept the install prompt, and leave all the sites it lists allowed.

**Zen:** the same steps, either way. You do not need to change any pref, because the file is
signed.

Mozilla's review of a new version can take from minutes to a few days. Meanwhile its release on
GitHub is a **pre-release**, "(unsigned pre-release)" in its title, with the unsigned file
`zen-recorder-<version>-unsigned.xpi` and the source code:

- **Firefox and Firefox Beta** refuse an unsigned add-on: wait for the signed file.
- **Zen, Firefox Developer Edition, Nightly and ESR** install it once `xpinstall.signatures.required`
  is `false` in `about:config`. That turns off the signature check for every add-on, so set it back
  to `true` once you installed the signed file over it. The pre-release's notes give the unsigned
  file's SHA-256.

Once Mozilla signed the version, the same release becomes a normal one: the signed file replaces the
unsigned one. The [latest release](https://github.com/zenfully-org/zen-recorder/releases/latest)
link skips pre-releases, so it always leads to the newest signed version. The signed file has the
same version as the unsigned one, so the browser does not swap it in by itself: install it over the
unsigned copy before you set the pref back, or the browser turns the unsigned copy off.

To build the extension from source instead, see [CONTRIBUTING.md](../CONTRIBUTING.md).

### In Google Chrome

Zen Recorder is not in the Chrome Web Store. Each release on GitHub carries a Chrome build,
`zen-recorder-<version>-chrome.zip`, which Chrome loads from a folder. Nothing signs it, so it
installs as soon as the release is out, pre-release or not.

1. Download `zen-recorder-<version>-chrome.zip` from the
   [latest release](https://github.com/zenfully-org/zen-recorder/releases/latest) and unzip it into
   a folder you keep. Chrome loads the extension from that folder every time it starts, so do not
   delete it.
2. Open `chrome://extensions`, turn on **Developer mode** (top right), click **Load unpacked** and
   choose the folder. Leave **Developer mode** on: recent versions of Chrome turn off an extension
   loaded from a folder while it is off ("Developer Mode Off. Some extensions were disabled."), and
   Zen Recorder then records nothing until you turn Developer mode on again.
3. Pin Zen Recorder from the puzzle-piece menu if you want its toolbar button in view.

Updates are not automatic in Chrome. For a new version, unzip its file over the same folder, then
click the reload icon on Zen Recorder's card in `chrome://extensions`. Your settings and the list
of recent recordings stay. The Chrome build is attached to the releases after 0.5.7.

If Chrome is set to ask where to save each file (**Settings** → **Downloads** → **Ask where to save
each file before downloading**), it asks for every recording and its notes when a meeting ends:
an extension cannot tell it not to. Turn that setting off to have them saved on their own (a Chrome
your organisation manages may keep it on: then choose the folder each time). If you close the
dialog, the recording is not saved: the popup says so and offers **Retry save**.

### Updates

In Firefox and the browsers built on it, updates are automatic. The browser checks for a new version once a day and installs it, from
Firefox Add-ons, whichever way you installed it. Your settings and the list of recent recordings
are kept.

After an update the popup may show **Grant access** for a service that is new in that version:
Firefox asks for each site's permission separately. The popup shows the same button for a site
you left out at install or turned off later. Without that permission, Zen Recorder cannot see the
calls on that site.

**Coming from 0.3.0 or older:** the add-on id changed, so Firefox installs the new version as a
second add-on and carries nothing over. Follow the one-time steps for the new add-on id in
[CHANGELOG.md](../CHANGELOG.md) first.

## Recording a meeting

### When it starts and stops

- Zen Recorder detects when you are in a call and starts recording once you have been let in and
  someone else is there. Nothing is recorded on a pre-join screen, in a lobby or in a waiting
  room. **Settings → Start recording** can start it as soon as the call is connected, even alone,
  and **Record automatically** turned off leaves the start to you.
- It stops and saves when the call ends, or when you press Stop.
- Pause, Resume and Stop are on the status card on the meeting page and in the toolbar popup.
  `Alt+Shift+R` starts or stops the recording of the meeting in the current tab (change it in
  `about:addons` → the gear icon → **Manage Extension Shortcuts**). In Chrome the shortcut is
  `Alt+Shift+S`, since `Alt+Shift+R` opens Chrome's Reading mode there (change it in
  `chrome://extensions/shortcuts`). In a split view, with the meeting beside the tab you are typing
  in, the shortcut starts or stops the meeting's recording.
- You can start recording by hand on any meeting page, even alone before the call connects. A page
  that shows no meeting, such as the service's home page or the page after you left a call, has
  nothing to record: the popup offers no **Record now** there, the shortcut starts nothing, and
  [Diagnostics](#diagnostics) say why.
- The file keeps the audio up to the moment you press Pause or Stop, even when the meeting page is
  busy, and nothing of a pause. On a busy page, saving starts a moment later.

### The status card

![The status card closed: a red dot and the time, 05:29](assets/status-card-compact.png)
![The status card open while paused: the microphone, the video tiles, and Resume and Stop buttons](assets/status-card-paused.png)

The status card on the meeting page stays out of the way: a small pill on the right edge, with a
dot that says whether it records and, while it does, how long it has run.

| Dot | Words | What it means |
|---|---|---|
| Red | **Recording** | Recording, with the time it has run. Amber words beside it say what it lacks: **Audio only** ([a full disk](#a-full-disk-or-a-disabled-add-on)) or **No audio** ([a recording without sound](#a-recording-without-sound)). |
| Amber bars | **Paused** | Paused: nothing is recorded until you press Resume. |
| A turning ring | **Saving…** | The recording stopped and its file is being saved. |
| A grey ring | **Waiting to be admitted**, **Waiting for participants**, **Ready to record** | Not recording yet: you are in a lobby or a waiting room, you are alone in the call, or you can press Record. |
| An amber square | **Not recording** | Not recording until the add-on has taken what the page holds ([a full disk](#a-full-disk-or-a-disabled-add-on)), after an encoder failed four times in a row (press Record to try again), in a call at an address Zen Recorder does not know ([a new address](#a-meeting-at-a-new-address)), or in a tab that was open before Zen Recorder ([reload it](#a-tab-open-before-zen-recorder)). |

- Click the card, or press Enter on it, for the details: the microphone, the video, and the
  Record, Pause, Resume and Stop buttons. Click again or press Escape to close them.
- Drag it anywhere. It comes back where you left it on that service (Meet, Zoom and Teams each
  keep their own place), after a reload and in later meetings, and stays inside the window when
  the window gets smaller.
- "Saved" and error messages appear next to it.
- It never takes the keyboard focus from the meeting, and keys pressed on it do not reach the
  meeting's shortcuts.
- **Settings → REC indicator** turns it off.

### The toolbar popup

The Zen Recorder button in the toolbar, a white speech bubble with a red dot, shows on its badge
what your meeting tabs do, all of them at once, whichever tab is in front:

| Badge | What it means |
|---|---|
| A white dot, **●**, on red | A meeting tab records. |
| **II** on orange | A meeting tab is paused. |
| **!** on amber | A meeting tab cannot record as it should: its video stopped, its sound has not started, or nothing records ([a full disk](#a-full-disk-or-a-disabled-add-on), [a recording without sound](#a-recording-without-sound), [an encoder failure](#an-encoder-failure), [a new address](#a-meeting-at-a-new-address)). The button's tooltip says which. It shows over a tab that records as it should. |

The button opens the popup:

- a card for each open meeting tab, with its state, the microphone, the video tiles, and
  **Record now**, **Pause**, **Resume** and **Stop & save**;
- the recent recordings, with their length, size and status, and **Show file**, **Retry save** or
  **Remove** where they apply;
- **Diagnostics**, which copies the log of what happened ([below](#diagnostics)), and
  **Settings**;
- **Grant access** when a meeting site's permission is missing.

### Video

- Video is on by default: 1080p, 15 fps, 2.5 Mbps, about 1.1 GB per hour. **Settings → Video**
  changes it or turns it off (audio only).
- It composites the meeting's own video tiles with name labels, including a shared screen, as they
  are laid out on the page, and keeps recording while the tab is in the background. Chat and
  captions panels are not captured.
- When the machine cannot keep up, the frame rate drops to 7.5 or 5 fps and comes back once the
  load allows. While nothing on screen changes (cameras off, a still slide) and the tab is in
  front, only about one frame per second is drawn and encoded.
- Video needs WebCodecs. With `privacy.resistFingerprinting` on (LibreWolf turns it on by
  default), Firefox hides WebCodecs from web pages, and recordings are audio only.

![A frame of a saved recording: three video tiles, You, Remote Person and Guest Two, each with its name label](assets/recording-frame.png)

### Audio

- The recording holds everyone's audio and your microphone.
- Muting in the meeting mutes your microphone in the recording too, on every service.
- Muting the meeting's tab in the browser (its speaker icon, "Mute site" or "Mute tab") silences
  what you hear, never the recording: everyone's audio and your microphone are recorded
  throughout.
- The recording follows the microphone the meeting has open: switching devices or running the
  service's microphone test keeps your voice in it.
- When the browser loses your microphone during a call (Chrome does when its sound system stops),
  the status card and the popup say **Disconnected** for it, and the recording goes on without
  your voice until the meeting opens a microphone again. In Chrome the others' sound can stop with
  it; reloading the meeting tab brings both back.
- In Chrome, presenting a tab with its sound ("Also share tab audio") puts that sound in the
  recording, as the others hear it, for as long as you present. The sound of a whole screen or a
  window ("Also share system audio") is left out, since it holds the meeting's own sound, which
  the recording already has: Diagnostics say so. Firefox shares no sound with a screen.
- Audio and video stay in step for the whole call: the file follows the clock of the audio it
  records, and a busy tab that gets the audio late puts no gaps in it.
- The first second or so of a recording can be silent while the browser starts the recorder's
  audio.

## Files

Recordings go to `Downloads/zen-recorder/YYYY-MM-DD_HH-mm_<meeting title>.webm`, in your
browser's download folder. Saving never asks where to put the file, even when the browser is set
to always ask where to save files: the meeting tab says "Recording saved" with the file's name,
and the popup lists it. **Settings → Files** changes the subfolder and the file name template.

- The template's tokens are `{date}`, `{time}`, `{title}`, `{code}` (the meeting's id) and
  `{provider}` (`meet`, `zoom` or `teams`). The default is `{date}_{time}_{title}`.
- A name that is already taken gets `(1)`, `(2)`… before the extension: for example two tabs of
  one meeting, or two meetings with the same title started in the same minute. Files are saved one
  at a time, so recordings that end together are all kept.
- A name keeps the title's letters and emoji but drops what the browser does not allow in a file
  name (invisible marks such as right-to-left marks or the joiner inside some emoji, control
  characters, Unicode noncharacters, and a `~`, space or dot at either end), and stops at 80
  characters. If the browser still refuses a name, the recording is saved as
  `YYYY-MM-DD_HH-mm_recording.webm`, and Diagnostics say why.
- The subfolder is cleaned the same way, so `~/Recordings` becomes `Recordings`, always inside the
  browser's download folder, never in your home folder. A subfolder name that ends in `.lnk`,
  `.local`, `.url`, `.scf`, `.desktop` or a `.{…}` extension gets an `_` for its last dot
  (`meetings.local` becomes `meetings_local`): the browsers do not accept such a folder name.
- A recording stopped before anything was recorded (Record and Stop at once) leaves no file. The
  popup lists it as failed with "nothing was recorded" and offers only **Remove** (a retry could
  only refuse again), and Diagnostics say so too.
- A recording with video stopped within its first second can hold the video alone or the audio
  alone: the other had nothing recorded yet. So can one made while Firefox can play no sound (it
  could open no sound device): video alone, for as long as it lasts, and Zen Recorder tells you
  ([a recording without sound](#a-recording-without-sound)). Its notes say what the file holds.
- Next to each recording, its [meeting notes](#meeting-notes) have the same name with `.md`,
  `(1)` included.

### Size and format

WebM, seekable: video in VP9, audio in Opus. With video, about 1.1 GB per hour; audio only (Opus
64 kbps), about 30 MB per hour.

### Playing a recording

VLC and every browser play the WebM files as they are. Windows Media Player needs the free
"VP9 Video Extensions" and "Web Media Extensions" from the Microsoft Store.

## Meeting notes

Every saved recording gets a Markdown file with the same name next to it: `Weekly sync.webm` and
`Weekly sync.md`, or `Weekly sync(1).md` beside `Weekly sync(1).webm`.

- It says what the meeting was (its service, title, link and date), when the recording started
  and stopped and why, and how long it is, with every event at its position in the recording, so
  a reader can seek to it.
- It says what the file holds, read from the file itself: video and audio, audio only (and why,
  when that is known), or video only.
- It says when you paused and resumed (the file leaves pauses out), when the call's connection
  dropped for more than 2 seconds and came back (others' audio may be missing there), when Zen
  Recorder was reloaded or updated during the recording, when your microphone was muted or not
  connected for more than 4 seconds (on Zoom and Microsoft Teams, which show your microphone, a
  mute of more than a second, as with push-to-talk), when the meeting's title changed, and when the
  meeting tab was in the background (where the page may show fewer people). A recording that
  starts muted, or in a background tab, says so from its start.
- When one meeting ends up in several files (the video failed and the recording went on audio
  only, you pressed Stop then Record, the call dropped and came back), each file's notes name the
  file they continue and how long after it they started, and the timeline says when the video
  failed.
- It also says what it does not know: a recording recovered after a crash has an estimated end,
  and a meeting tab opened before an update sends no events until it is reloaded.
- It lists who was in the call, you first, and when each person joined and left, at their
  positions in the recording. The meeting pages show only the people on screen, so the notes name
  who came or went only when the page shows everyone in the call; otherwise they say how many
  people are in the call. Someone who drops out and is back within 10 seconds did not leave. On
  Zoom, whose page does not mark your own tile, you are listed as yourself and as the person on
  your tile.
- It says when someone shared a screen and who, where the meeting page shows who shares (Zoom,
  Microsoft Teams; Google Meet's page does not), and when you shared your own screen from the
  meeting tab, on every service.
- In a very large meeting the notes keep at most 20 000 events per recording; past that they keep
  the recording's own events and the number of people, and say that events are missing.
- The file holds one machine-readable block in a versioned, documented format
  ([`meeting-notes-format.md`](meeting-notes-format.md)), so an AI assistant or another tool can
  parse it.
- **Settings → Meeting notes** chooses **Off** (no file), **Timeline only (no names)**, or
  **Timeline and participant names** (the default). The meeting's title is kept in every mode.
- The notes are written on your computer, like the recording, and sent nowhere.
- When a notes file cannot be saved, the recording stays saved, and Diagnostics say why.

## When something goes wrong

Zen Recorder is built never to lose a meeting. Audio and video are kept every few seconds
(**Settings → Advanced → Chunk interval**, 3 seconds by default) while the call goes on.

### A closed tab, a crash

- Closing the meeting tab or leaving the page ends the recording. The file is saved within
  seconds under its usual name, without the last second or two the tab had not handed over yet.
- A crashed tab still yields a `(recovered)` file about 10 seconds later, and a browser crash one
  the next time the browser starts.
- If even that cannot be stored (a full disk), the popup says "not saved yet (tab closed)" a
  minute later and offers **Retry save**. A retried save keeps `(recovered)` in the name.
- Quitting the browser while a recording runs (its Quit command, or shutting down or logging out
  of the computer) is like a browser crash: the last few seconds the meeting page still held never
  reach the add-on, and the file is saved the next time the browser starts, as `(recovered)` and
  without them. To keep every second, press Stop or leave the call, and let the file save, before
  you quit.

### An encoder failure

- When the encoder fails mid-call, the file so far is saved and the recording goes on in a new
  file (audio only if the video was the problem), which starts at once, even while the add-on
  cannot take the recording.
- If you had paused, it stays paused: nothing is recorded until you press Resume, which starts the
  new file.
- An encoder that fails four times in a row is not restarted again: the status card and the popup
  say "Recording failed", the toolbar button shows **!** on amber, and Record tries again.
- In Chrome, a restart of the browser's graphics process (after a graphics driver update or reset,
  for one) can leave the video encoder holding frames without a word. The video then stands still
  for a few seconds and goes on in the same file, with a new encoder; the sound goes on throughout.
  Diagnostics say "went on with a new one".

### A full disk, or a disabled add-on

When the add-on cannot take the recording for minutes (a full disk, or the add-on disabled during
a call), the meeting page keeps every part of it:

- It holds at most 64 MiB of video recordings, about 3.5 minutes, and 64 MiB of audio-only ones,
  however many files that is.
- Past that, the video stops and the call goes on as audio only, in a new file, which takes 40
  times less, until the add-on has taken the video part and keeps up again: then the video comes
  back, in another new file.
- When the audio-only part fills up too, recording stops until the add-on has taken it.
- While that lasts, the status card says so in amber words, **Audio only** or **Waiting for
  space**, its details say what happened, and a message next to it tells you the first time. The
  popup's card for that meeting says the same, and the toolbar button shows **!** on amber, its
  tooltip saying what is wrong. The words go once the add-on has taken what the page held.
- A recording that ends and starts again meanwhile (an encoder error, Stop then Record, a new
  meeting in the same tab) goes on at once in a new file.
- Every file is saved whole once the add-on is back, even when it restarted meanwhile, and the
  Diagnostics log says why each one stopped.
- When the disk is full, the meeting tab that records says so in an error message next to its
  status card, once, so you can free some space before the video stops. It says so again only if
  saving worked in between.

### A download folder the browser cannot write into

A download folder that was deleted is made again at the next save. When the browser cannot write
there at all (a file has the subfolder's name, or the browser may not write into the folder), the
save fails, and the meeting tab's error message, the popup's row and Diagnostics say that the
download folder is the cause. Fix the folder, then press **Retry save** in the popup: the
recording is kept until it is saved. Chrome may ask where to save the file instead.

### A browser that may not download

A Chrome that your organisation manages can forbid every download, and so can a parent's
controls. The save then fails, and the meeting tab's error message, the popup's row and
Diagnostics say that a policy of the browser blocks it. Ask whoever manages the browser to allow
downloads, then press **Retry save** in the popup: the recording is kept until it is saved.

### A recording without sound

A recording's sound, the call's and your microphone's, goes through Firefox's own audio, which
runs only once Firefox can play sound. With no speakers or headphones it can use, or a sound
system that is stuck, the video records on and the sound does not.

- When a recording with video has no sound 5 seconds in, the status card still says
  **Recording**, with **No audio** beside it in amber; its details say what to do, and a message
  next to it tells you once. The popup's card for that meeting says the same, the toolbar button
  shows **!** on amber, and the Diagnostics log has one line.
- Check that the computer can play sound (its speakers or headphones, its sound settings), then
  reload the meeting tab: the recording so far is saved, and recording starts again once you are
  back in the call.
- If the sound starts later on its own, the words go, and the file is silent up to that moment.
- Until the sound starts, the meeting tab keeps the recording's video in memory, as much as the
  file grows (about 1.1 GB an hour), and hands it over when the recording stops.

### A meeting at a new address

Zen Recorder knows a meeting by its address: `meet.google.com/abc-defg-hij`, Zoom's
`app.zoom.us/wc/<number>/…`, the session a Zoom Events lobby shows. When a service starts opening meetings at an address Zen Recorder
does not know yet, it cannot tell which meeting the call is, and records nothing there, not even on
Record. It says so instead of looking ready:

- The status card shows **Not recording** and **Unknown address**, without a Record button, and a
  message next to it tells you once. The popup's card for that meeting says the same, and the
  toolbar button shows **!** on amber.
- The Diagnostics log has one line for each such address, with the service's host and the
  path's shape: every letter as `a` and every digit as `0` (`/meet/abc-defg-hij` is
  `/aaaa/aaa-aaaa-aaa`), never the path itself.
- Check for an update of Zen Recorder. If none knows the address yet, a bug report with that line
  tells us which address to learn.

Google Meet calls show this. Teams knows a call by its call screen, wherever its address, and Zoom
by its meeting number: at an address Zen Recorder does not know, a Zoom meeting looks like no call
at all, and nothing says so yet.

### A call screen Zen Recorder does not know yet

Microsoft Teams redraws its call screen now and then. Zen Recorder still records a Teams call whose
screen it does not know, by the call's sound and video, but cannot read off the screen who is in
the call, whether your microphone is muted or how many people there are: the notes leave those
out. The Diagnostics log says so in one line, `in a call on a screen this version does not know`.
Check for an update; if none knows the screen yet, a bug report with that line tells us to learn it.

The same holds for the microphone button. When Teams shows it in a state Zen Recorder does not
know, Zen Recorder records your microphone rather than risk losing your voice, even if you muted
it, and the Diagnostics log says so in one line, `the microphone button shows a state this version
does not know`.

### A tab open before Zen Recorder

Zen Recorder hears a call through the page: it has to be in the page before the page opens your
microphone and the call. A meeting tab that was already open when you installed Zen Recorder,
turned it on, or gave it access to the site has its microphone and call open already, so Zen
Recorder cannot hear them. Rather than record the video with no sound, it records nothing there and
says so:

- The status card shows **Not recording** and **Reload needed**, without a Record button, and a
  message next to it tells you once. The popup's card for that meeting says the same, and the
  toolbar button shows **!** on amber.
- The Diagnostics log has one line: `started after this page loaded`.

Reload the tab. A call in progress has to be joined again; after that, it records as usual.

### An update or a reload in the middle of a call

Zen Recorder survives extension reloads and updates mid-call: the recorder inside the page keeps
going and the file stays whole, even when the update comes just as the recording stops. The file
is still saved under its own name.

### Diagnostics

The popup's **Diagnostics** button copies a log of what happened, for bug reports. It includes
what the video costs on this machine ("video perf" lines) and how the audio keeps time ("audio
clock" lines). The log names your recordings' files, and so their meeting titles: read it before
you share it.

## Services

| Service | Where it works | Notes |
|---|---|---|
| Google Meet | `meet.google.com` | The reference implementation; live-tested with two participants and a shared screen. In Chrome, Meet can show the call in a picture-in-picture window (its "Open picture-in-picture", or by itself when you switch tabs): the recording takes the video from that window while it is open. |
| Zoom | the web client (`app.zoom.us/wc/…`, "Join from browser"), and Zoom Events sessions in the browser (`events.zoom.us`); not the desktop app | Join the meeting's audio ("Join Audio by Computer") or there is nothing to record. While the Zoom tab is in the background Zoom stops showing your own camera, so the recording shows initials for that time (audio is unaffected). The recording ends when you leave or when the host ends the meeting (then about 5 seconds later, or as soon as you click OK). Closing the tab ends it too. Live-tested with two participants, a screen share and the waiting room. A Zoom Events session records like a meeting, named after the session, with the session's id as the meeting id and no link in the notes (the session's page opens no meeting by itself); a webinar's attendees see no participant count, so the notes give none. Zoom Events was modelled on a saved session page; the live test is pending. |
| Microsoft Teams | `teams.microsoft.com`, `teams.live.com`, `teams.cloud.microsoft` | Signed-in calls have no meeting id in the address: `{code}` in the file name template is `teams-call` for them (the default template uses the title). Live-tested up to the lobby so far; the in-call test is pending. |

> [!IMPORTANT]
> This records other people without any browser-level indicator. Many jurisdictions require
> all-party consent. Tell the people in your call.

## Settings

The popup's **Settings** button opens them. Changes apply at once, open meeting tabs included.

| Setting | Default | What it does |
|---|---|---|
| Recording → Record automatically | on | Starts recording when you join a call. Off: press Record on the status card or in the popup. |
| Recording → Start recording | once someone else is in the call | Starts once you have been let in and someone else is there, counted from the people the meeting page shows: someone who joins muted counts too. The other choice starts as soon as the call is connected, even alone. |
| Recording → Audio quality (Opus) | 64 kbps | 32 to 128 kbps. |
| Recording → REC indicator | on | Shows the status card on the meeting page. |
| Video → Record video | on | Off records audio only. |
| Video → Resolution, Frame rate, Video quality (VP9) | 1080p, 15 fps, 2.5 Mbps | Lower values make smaller files; a lower frame rate uses less CPU on the meeting tab. |
| Video → Name labels | on | Draws the participants' names on the tiles. |
| Video → Keep tiles updating in background tabs (experimental) | off | Makes the meeting page believe its tab is visible while recording. |
| Files → Subfolder inside Downloads | `zen-recorder` | Where the files go, inside the browser's download folder. |
| Files → Filename template | `{date}_{time}_{title}` | See [Files](#files). |
| Meeting notes → Notes file | Timeline and participant names | Or Timeline only (no names), or Off. |
| Advanced → Chunk interval (seconds) | 3 | How often audio is persisted. Smaller loses less on a crash. |
| Advanced → Keep raw copy | off | Also saves the untouched MediaRecorder output, for debugging. |

## Privacy and storage

- Zen Recorder records the audio and video of the meetings you take part in, on the services
  above, and saves them as files in your Downloads folder.
- While a recording runs, its pieces are kept in the browser's own storage (IndexedDB) so that a
  crash loses nothing. They are deleted once the file is saved. Pieces of a recording whose start
  never reached Zen Recorder cannot become a file; they are deleted a day after the last one
  arrived. The popup's list of recent recordings (file names, sizes, status) stays in the
  extension's storage.
- The meeting notes are files next to the recordings. Until a notes file is written, what it will
  say waits in the same storage, and is deleted once the file is saved. Settings can leave the
  participants' names out of the notes, or turn the notes off.
- It sends nothing anywhere: no servers, no accounts, no analytics, no crash reports. The
  extension's manifest declares that it collects no data.
- The Diagnostics log stays in the browser. The popup's **Diagnostics** button copies it to your
  clipboard only when you press it. The log names your recordings' files, and so their meeting
  titles: read it before you share it.
- Asking the other people in the call for their consent is up to you (see the note under
  [Services](#services)).

The [privacy policy](https://zenfully-org.github.io/zen-recorder/privacy.html) says all of this in
full (its source is [`docs/store/privacy.md`](store/privacy.md)).
