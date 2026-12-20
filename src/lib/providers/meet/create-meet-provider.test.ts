import { describe, expect, it } from 'vitest';
import { describeProviderContract } from '@/test/describe-provider-contract';
import { createFakeMeetPage } from '@/test/fakes/create-fake-meet-page';
import { createFakeVideoTile } from '@/test/fakes/create-fake-video-tile';
import { createMeetProvider } from './create-meet-provider';
import { getMeetDescriptor } from './get-meet-descriptor';

const at = (pathname: string) => ({ hostname: 'meet.google.com', pathname, search: '', hash: '' });
const meet = createFakeMeetPage(document);
/** A provider whose clock stands at `now()` ms. */
const providerAt = (now: () => number = () => 0) => createMeetProvider({ now });

function callControls(): HTMLElement {
  const icon = document.createElement('i');
  icon.className = 'google-symbols';
  icon.textContent = 'call_end';
  return icon;
}

describeProviderContract({
  descriptor: getMeetDescriptor(),
  createProvider: () => providerAt(),
  pages: {
    landing: () => {
      document.title = 'Google Meet';
      return at('/landing');
    },
    lobby: () => {
      // "Still trying to get in…": leave button and chat are there, tiles are not.
      document.title = 'Meet - abc-defg-hij';
      meet.showLobby();
      return at('/abc-defg-hij');
    },
    inCall: () => {
      document.title = 'Standup - Google Meet';
      meet.showCall({ others: [{ name: 'Ana' }] });
      return at('/abc-defg-hij');
    },
    call: (spec) => {
      document.title = 'Standup - Google Meet';
      meet.showCall(spec);
      return at('/abc-defg-hij');
    },
    inPictureInPicture: (pictureInPicture) => {
      document.title = 'Standup - Google Meet';
      meet.showCallInPictureInPicture(pictureInPicture, { others: [{ name: 'Ana' }] });
      return at('/abc-defg-hij');
    },
  },
  inCallTiles: 2,
});

describe('createMeetProvider', () => {
  it('takes the meeting id from the URL and the title from the tab title', () => {
    document.body.replaceChildren();
    document.title = 'Weekly sync - Google Meet';
    const provider = providerAt();
    expect(provider.readMeeting({ location: at('/abc-defg-hij'), document })).toEqual({
      meetingId: 'abc-defg-hij',
      title: 'Weekly sync',
      admitted: false,
      remoteParticipants: null,
    });
  });

  it('names the meeting without the "Meet - " its tab title starts with', () => {
    document.body.replaceChildren();
    document.title = 'Meet - Weekly sync';
    const provider = providerAt();
    expect(provider.readMeeting({ location: at('/abc-defg-hij'), document })).toMatchObject({
      meetingId: 'abc-defg-hij',
      title: 'Weekly sync',
    });
  });

  it('reads a meeting Meet opens at /meet/<code> as the same meeting, titled as there', () => {
    document.body.replaceChildren();
    meet.showCall({ others: [{ name: 'Ana' }] });
    document.title = 'Meet: Weekly sync';
    const provider = providerAt();
    const location = at('/meet/abc-defg-hij');
    expect(provider.readMeeting({ location, document })).toEqual({
      meetingId: 'abc-defg-hij',
      title: 'Weekly sync',
      admitted: true,
      remoteParticipants: 1,
    });
    expect(provider.readPresence({ location, document })).toMatchObject({ count: 2 });
  });

  // The state the page session tells the person about: the call is there, its meeting is not.
  it.each(['/zz/abc-defg-hij', '/_meet/abc-defg-hij', '/call/2026/abc-defg-hij'])(
    'reads a call at an address it does not know (%s) as admitted with no meeting',
    (path) => {
      document.body.replaceChildren();
      meet.showCall({ others: [{ name: 'Ana' }] });
      document.title = 'Weekly sync - Google Meet';
      const read = providerAt().readMeeting({ location: at(path), document });
      expect(read).toMatchObject({ meetingId: null, admitted: true });
    },
  );

  it("reads the mute from Meet's microphone button: in Chrome the track the recorder follows stays on", () => {
    document.body.replaceChildren();
    const button = document.createElement('button');
    button.setAttribute('data-is-muted', 'true');
    const icon = document.createElement('i');
    icon.className = 'google-symbols';
    icon.textContent = 'mic_off';
    button.append(icon);
    document.body.append(button);
    expect(providerAt().readMicMuted?.(document)).toBe(true);
  });

  it('sees who is in the call only once admitted to a meeting, counted by the people badge', () => {
    document.body.replaceChildren();
    meet.showCall({ others: [{ name: 'Ana' }, { name: 'Ben' }] });
    const provider = providerAt();
    expect(provider.readPresence({ location: at('/landing'), document })).toBeNull();
    expect(provider.readPresence({ location: at('/abc-defg-hij'), document })).toMatchObject({
      participants: [
        { name: 'You', self: true },
        { name: 'Ana', self: false },
        { name: 'Ben', self: false },
      ],
      count: 3,
    });
    document.querySelector('[data-avatar-count]')?.remove();
    expect(provider.readPresence({ location: at('/abc-defg-hij'), document })?.count).toBeNull();
    document.querySelector('.google-symbols')?.remove();
    expect(provider.readPresence({ location: at('/abc-defg-hij'), document })).toBeNull();
  });
});

// Meet's "Open picture-in-picture" (and Chrome's automatic one) moves the call's tiles into a
// Document Picture-in-Picture window and leaves the page its call controls and people badge.
describe('createMeetProvider, the call in a picture-in-picture window', () => {
  const showInPictureInPicture = (): Document => {
    document.body.replaceChildren();
    document.title = 'Standup - Google Meet';
    const pictureInPicture = document.implementation.createHTMLDocument('');
    meet.showCallInPictureInPicture(pictureInPicture, { others: [{ name: 'Ana' }] });
    return pictureInPicture;
  };

  it('reads the call admitted, with its people, from the tiles in the window', () => {
    const pictureInPicture = showInPictureInPicture();
    const location = at('/abc-defg-hij');
    const provider = providerAt();
    expect(provider.readMeeting({ location, document, pictureInPicture })).toEqual({
      meetingId: 'abc-defg-hij',
      title: 'Standup',
      admitted: true,
      remoteParticipants: 1,
    });
    expect(provider.readPresence({ location, document, pictureInPicture })).toMatchObject({
      participants: [
        { name: 'You', self: true },
        { name: 'Ana', self: false },
      ],
      count: 2,
    });
  });

  it('finds the tiles in the window, and none on the page', () => {
    const pictureInPicture = showInPictureInPicture();
    const provider = providerAt();
    expect(provider.findTiles(pictureInPicture).map((tile) => tile.name)).toEqual(['You', 'Ana']);
    expect(provider.findTiles(document)).toEqual([]);
  });
});

describe('createMeetProvider, the people in the call', () => {
  const read = (provider = providerAt()) =>
    provider.readMeeting({ location: at('/abc-defg-hij'), document });

  /** In the call, with Meet's people badge counting `people` (the user included) when given. */
  function inCall(people?: string) {
    document.body.replaceChildren();
    document.title = 'Standup - Google Meet';
    const self = createFakeVideoTile(document, { participantId: 'me', self: true, name: 'You' });
    document.body.append(callControls(), self.container);
    if (people !== undefined) {
      const badge = document.createElement('span');
      badge.setAttribute('data-avatar-count', people);
      document.body.append(badge);
    }
  }

  it.each([
    ['1', 0],
    ['2', 1],
    ['5', 4],
  ])('counts the others from the people count %s', (people, others) => {
    inCall(people);
    expect(read()).toMatchObject({ admitted: true, remoteParticipants: others });
  });

  // Meet draws its people badge after the call screen: none, then 0, then the count, 1-2 s after
  // admission (2026-12-11). Read as unknown, the remote audio decided, and Meet connects its audio
  // slots before anyone joins: a recording started with the user alone in the call.
  it.each([
    ['no people badge yet', undefined],
    ['a people badge that reads 0', '0'],
  ])('counts nobody else for 10 s after admission while Meet shows %s', (_, people) => {
    let now = 50_000;
    const provider = providerAt(() => now);
    inCall(people);
    expect(read(provider)).toMatchObject({ admitted: true, remoteParticipants: 0 });
    now += 9_999;
    expect(read(provider)).toMatchObject({ admitted: true, remoteParticipants: 0 });
    now += 1;
    expect(read(provider)).toMatchObject({ admitted: true, remoteParticipants: null });
  });

  it('leaves the count to the remote audio once a call has shown no people badge for 10 s', () => {
    let now = 0;
    const provider = providerAt(() => now);
    inCall();
    read(provider);
    now = 10_000;
    expect(read(provider)).toMatchObject({ admitted: true, remoteParticipants: null });
    inCall('3');
    expect(read(provider)).toMatchObject({ admitted: true, remoteParticipants: 2 });
  });

  it('waits for the people badge again at the next admission', () => {
    let now = 0;
    const provider = providerAt(() => now);
    inCall();
    read(provider);
    now = 20_000;
    meet.showLobby();
    document.body.replaceChildren();
    expect(read(provider)).toMatchObject({ admitted: false, remoteParticipants: null });
    now = 25_000;
    inCall();
    expect(read(provider)).toMatchObject({ admitted: true, remoteParticipants: 0 });
  });

  it('counts no one before the user is let in', () => {
    // Meet's join screen shows who is in the call already; that is not the call the user is in.
    document.body.replaceChildren();
    const badge = document.createElement('span');
    badge.setAttribute('data-avatar-count', '3');
    document.body.append(callControls(), badge);
    expect(read()).toMatchObject({ admitted: false, remoteParticipants: null });
  });
});
