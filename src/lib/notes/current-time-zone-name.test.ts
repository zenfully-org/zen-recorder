import { describe, expect, it } from 'vitest';
import { currentTimeZoneName } from './current-time-zone-name';

describe('currentTimeZoneName', () => {
  it.each([
    ['Asia/Calcutta', 'Asia/Kolkata'],
    ['Europe/Kiev', 'Europe/Kyiv'],
    ['Asia/Saigon', 'Asia/Ho_Chi_Minh'],
    ['Asia/Katmandu', 'Asia/Kathmandu'],
    ['Asia/Rangoon', 'Asia/Yangon'],
    ['America/Godthab', 'America/Nuuk'],
    ['America/Buenos_Aires', 'America/Argentina/Buenos_Aires'],
    ['America/Indianapolis', 'America/Indiana/Indianapolis'],
    ['America/Louisville', 'America/Kentucky/Louisville'],
    ['Atlantic/Faeroe', 'Atlantic/Faroe'],
    ['Pacific/Enderbury', 'Pacific/Kanton'],
  ])('names %s, as Chrome reports the zone, by its current IANA name %s', (reported, current) => {
    expect(currentTimeZoneName(reported)).toBe(current);
  });

  it.each([
    ['a current name', 'Asia/Kolkata'],
    ['a zone never renamed', 'Europe/Berlin'],
    ['UTC', 'UTC'],
    ['a name of no zone', 'Mars/Olympus_Mons'],
    ["a name of the table object's prototype", 'constructor'],
  ])('leaves %s as it is', (_label, name) => {
    expect(currentTimeZoneName(name)).toBe(name);
  });

  // Every pair is one zone under two names: the times of a year read the same in both.
  it('names the same zone by both names, through a year of daylight saving changes', () => {
    const renamed = [
      'Africa/Asmera',
      'America/Buenos_Aires',
      'America/Catamarca',
      'America/Coral_Harbour',
      'America/Cordoba',
      'America/Godthab',
      'America/Indianapolis',
      'America/Jujuy',
      'America/Louisville',
      'America/Mendoza',
      'Asia/Calcutta',
      'Asia/Katmandu',
      'Asia/Rangoon',
      'Asia/Saigon',
      'Atlantic/Faeroe',
      'Europe/Kiev',
      'Pacific/Enderbury',
      'Pacific/Ponape',
      'Pacific/Truk',
    ];
    const instants = Array.from({ length: 12 }, (_, month) => Date.UTC(2026, month, 15, 12));
    const wall = (zone: string) =>
      instants.map((instant) =>
        new Intl.DateTimeFormat('en-US', {
          timeZone: zone,
          timeZoneName: 'longOffset',
          hour: 'numeric',
        }).format(instant),
      );
    const differing = renamed.filter((name) => {
      const current = currentTimeZoneName(name);
      return current === name || wall(current).join() !== wall(name).join();
    });
    expect(differing).toEqual([]);
  });
});
