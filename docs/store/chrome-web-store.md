# Listing Zen Recorder on the Chrome Web Store

What the Chrome Web Store's developer dashboard asks for Zen Recorder, ready to paste. The store
gets its own build: `ZEN_RECORDER_CHANNEL=store pnpm zip:chrome` makes
`zen-recorder-<version>-chrome.zip` without the manifest's `key`, which the store refuses on a new
item. The release workflow builds it as `zen-recorder-<version>-chrome-store.zip` and keeps it in
the run's artifact.

The extension's name and its manifest description come from
`src/lib/project/get-project-texts.ts`, like the other stores' texts in [`listing.md`](listing.md).
The privacy policy is [`privacy.md`](privacy.md), published as the project site's `privacy.html`.
A test fails when the permission justifications below and Chrome's manifest disagree.

## Store listing

| Field | Value |
|---|---|
| Title | Zen Recorder (the store takes it from the manifest) |
| Summary | the short description of [`listing.md`](listing.md), which the store takes from the manifest (132 characters at most) |
| Description | the text below |
| Category | Communication |
| Language | English |
| Store icon | `docs/store/images/icon.png`, 128 × 128 |
| Screenshots | the four of [`images/chrome/`](images/chrome/), 1280 × 800, taken in Chrome (`E2E_BROWSER=chrome pnpm store:screenshots`), in the order of [`listing.md`](listing.md)'s captions |
| Small promo tile, marquee, video | none |
| Official URL | none |
| Homepage URL | https://zenfully-org.github.io/zen-recorder/ |
| Support URL | https://github.com/zenfully-org/zen-recorder/issues |
| Mature content | no |

## Description

The store shows the description as plain text, so it has no Markdown.

```text
Record your Google Meet, Zoom and Microsoft Teams calls to your own computer. Nothing is uploaded.

Each meeting is saved as two files in your Downloads folder:
- The recording (WebM): everyone's voice, your microphone, and the video as you see it, shared screen included.
- The notes (Markdown): what the meeting was, when the recording started and stopped, and what happened when, with times that point into the recording. Ready to hand to an AI assistant.

How it works
- Starts by itself once you are in a call with someone else, and saves when the call ends.
- Record, pause and stop from the small card on the meeting page or from the toolbar button. Alt+Shift+S starts or stops.
- A tab that closes or crashes still leaves its file.
- Video, or audio only: about 1.1 GB or 30 MB per hour.

Works with Google Meet, Zoom in the browser ("Join from browser") and Microsoft Teams on the web, in Google Chrome on the desktop.

Private. No servers, no accounts, no tracking. Privacy policy: https://zenfully-org.github.io/zen-recorder/privacy.html

Ask first. Recording people can require their consent where you live. Tell the people in your call.

Open source, MIT licence: https://github.com/zenfully-org/zen-recorder

Zen Recorder is an independent project. It is not affiliated with, endorsed by or sponsored by Zen Browser or its team. The maintainer uses Zen Browser, which is why the recorder targets Firefox-based browsers.
```

## Privacy practices

### Single purpose

```text
Zen Recorder records the user's own Google Meet, Zoom and Microsoft Teams calls to files on the user's computer: the call's audio and video, and notes about the meeting with times that point into the recording.
```

### Permission justifications

One field per permission in Chrome's manifest. [`permissions.md`](permissions.md) has the longer
version, for Firefox.

#### `storage`

```text
Keeps the settings of the Options page and the Diagnostics log in storage.local, on the user's computer. Nothing is synced or sent anywhere.
```

#### `unlimitedStorage`

```text
A recording in progress is kept in the extension's IndexedDB as it is recorded, a piece every few seconds, so a crashed tab or browser loses nothing. With video an hour takes about 1.1 GB, more than the share of the disk the extension gets otherwise. The pieces are deleted once the file is saved.
```

#### `downloads`

```text
Saves each recording and its notes as files in the Downloads folder (downloads.download), waits until Chrome has written them (downloads.search), and lets the popup show a saved file in its folder (downloads.show).
```

#### `notifications`

```text
Shows "Meeting recording saved" with the file's name once a file is saved. Recordings stop and save by themselves when a call ends, so this tells the user where the file went.
```

#### `alarms`

```text
Shortly after the extension starts, an alarm runs the recovery pass: a recording whose tab crashed, or whose browser closed in the middle of a meeting, is saved from the pieces kept in IndexedDB. An alarm wakes the service worker, which a timer does not.
```

#### `scripting`

```text
Chrome does not put content scripts into the tabs already open when the extension is installed, updated or turned on, or when the user grants it a site. The service worker puts the manifest's own two content scripts into the meeting tabs open then (scripting.executeScript), and nothing else, so such a tab shows its status card and says it needs a reload instead of showing nothing.
```

#### `offscreen`

```text
The service worker cannot make object URLs for the files it saves (URL.createObjectURL). An offscreen document, opened with the reason BLOBS, makes them for downloads.download and revokes them once the file is written. It shows nothing and loads nothing else.
```

#### Host permissions

```text
https://meet.google.com/*, https://*.zoom.us/*, https://teams.microsoft.com/*, https://teams.live.com/*, https://teams.cloud.microsoft/*: the meeting pages of Google Meet, Zoom (its web client, on several subdomains, and Zoom Events) and Microsoft Teams. On those sites only, a content script in the page's world wraps getUserMedia and RTCPeerConnection to receive the call's audio and video tracks and records them in the page; a second content script relays the recorded pieces to the service worker, which stores them and saves the file. They read what the meeting page shows (its title, the meeting code, how many people are in the call, the names on the video tiles, whether the microphone is muted) and no chat, captions or cookies.
```

### Remote code

"No, I am not using remote code." Every script the extension runs is in the zip, built from this
repository, and the extension makes no network requests of its own.

### Data usage

The store asks which kinds of user data an extension handles, even when it never leaves the
user's computer, as is the case here: Zen Recorder sends nothing anywhere.

| Kind of data | Handled | What |
|---|---|---|
| Personal communications | yes | the call's audio and video, saved as the recording |
| Personally identifiable information | yes | the names of the people in the call, as the meeting page shows them: in the video and in the notes |
| Website content | yes | the meeting page's title and what it says about the call: who joins and leaves, who shares their screen, whether the user's microphone is muted |
| Web history | yes | the meeting's address and the time of the recording, in the notes |
| Health, financial and payment, authentication, location, user activity | no | |

The three certifications all hold: the data is not sold or transferred to third parties, not used
for anything but recording the meeting, and not used to determine creditworthiness or for lending.

### Privacy policy

https://zenfully-org.github.io/zen-recorder/privacy.html

## Distribution

Public, free, every region.

## Test instructions

None needed: no account, no payment. To try it, join a Google Meet call with someone else (a
second Chrome profile works). Recording starts once you have been let in and someone else is there,
and the card on the page says so. Leave the call, or press Stop on the card or in the popup, and the
file is saved under `Downloads/zen-recorder/`.
