/**
 * Zones the tz database renamed, by the name CLDR keeps for them. A browser built on V8 (Chrome)
 * reports the zone it runs in by its CLDR name, Firefox by its IANA one, so the same machine gave
 * `Asia/Calcutta` in Chrome and `Asia/Kolkata` in Firefox. The tz database keeps the old names
 * only as links in its `backward` file, which some systems no longer install by default (Debian
 * 13 moved them to `tzdata-legacy`), so a reader there could not find the zone of the notes.
 * Every zone of CLDR's `common/bcp47/timezone.xml` whose `iana` attribute differs from its first
 * alias (CLDR as of 2026-12).
 */
const RENAMED = new Map<string, string>([
  ['Africa/Asmera', 'Africa/Asmara'],
  ['America/Buenos_Aires', 'America/Argentina/Buenos_Aires'],
  ['America/Catamarca', 'America/Argentina/Catamarca'],
  ['America/Coral_Harbour', 'America/Atikokan'],
  ['America/Cordoba', 'America/Argentina/Cordoba'],
  ['America/Godthab', 'America/Nuuk'],
  ['America/Indianapolis', 'America/Indiana/Indianapolis'],
  ['America/Jujuy', 'America/Argentina/Jujuy'],
  ['America/Louisville', 'America/Kentucky/Louisville'],
  ['America/Mendoza', 'America/Argentina/Mendoza'],
  ['Asia/Calcutta', 'Asia/Kolkata'],
  ['Asia/Katmandu', 'Asia/Kathmandu'],
  ['Asia/Rangoon', 'Asia/Yangon'],
  ['Asia/Saigon', 'Asia/Ho_Chi_Minh'],
  ['Atlantic/Faeroe', 'Atlantic/Faroe'],
  ['Europe/Kiev', 'Europe/Kyiv'],
  ['Pacific/Enderbury', 'Pacific/Kanton'],
  ['Pacific/Ponape', 'Pacific/Pohnpei'],
  ['Pacific/Truk', 'Pacific/Chuuk'],
]);

/** A time zone by its current IANA name: `Asia/Kolkata` for the `Asia/Calcutta` Chrome reports. */
export function currentTimeZoneName(name: string): string {
  return RENAMED.get(name) ?? name;
}
