---

### Install in Firefox and Zen

Open [Zen Recorder on Firefox Add-ons](https://addons.mozilla.org/firefox/addon/zen-recorder/) and click **Add to Firefox**. It works in
Firefox 140 or later and in the browsers built on it (Zen, LibreWolf, Floorp, Waterfox and
others), on the desktop. Accept the install prompt: it lists the sites the recorder works on
(Google Meet, Zoom, Microsoft Teams); leave them all allowed.

Or install the `.xpi` below, the same file signed by Mozilla: download it, then drag it onto a
browser window, or open `about:addons`, click the gear icon and choose **Install Add-on From
File…**.

**Zen:** the same steps. You do not need to change any pref, because the file is signed.

**Updates are automatic**, from addons.mozilla.org, however you installed it. After an update the
popup may show **Grant access** for a service that is new in that version: Firefox asks for each
site's permission separately.

### Install in Google Chrome

Zen Recorder runs in Google Chrome 147 or later, on the desktop. It is not in the Chrome Web Store:
Chrome loads it from a folder.

1. Download `zen-recorder-<version>-chrome.zip` below and unzip it into a folder you keep. Chrome
   loads the extension from that folder every time it starts, so do not delete it.
2. Open `chrome://extensions`, turn on **Developer mode** (top right), click **Load unpacked** and
   choose the folder. Leave **Developer mode** on: recent versions of Chrome turn off an extension
   loaded from a folder while it is off ("Developer Mode Off. Some extensions were disabled."), and
   Zen Recorder then records nothing until you turn Developer mode on again.
3. Pin Zen Recorder from the puzzle-piece menu if you want its toolbar button in view.

**Updates are not automatic in Chrome.** For a new version, unzip its file over the same folder,
then click the reload icon on Zen Recorder's card in `chrome://extensions`. Your settings and the
list of recent recordings stay.

**If Chrome asks where to save each file** (Settings → Downloads), it asks for every recording and
its notes: turn that setting off to have them saved on their own.

The `-sources.zip` asset holds the source code this version was built from.

### About

> Zen Recorder is an independent project. It is not affiliated with, endorsed by or sponsored by
> Zen Browser or its team. The maintainer uses Zen Browser, which is why the recorder targets
> Firefox-based browsers.

Nothing leaves your machine: no servers, no accounts, no uploads, no telemetry. The
[privacy policy](https://zenfully-org.github.io/zen-recorder/privacy.html) says what the extension
stores and where.
