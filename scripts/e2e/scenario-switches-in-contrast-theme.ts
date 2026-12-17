/**
 * E2e scenario 129, run against every provider's fixture page: under a contrast theme the Options
 * page's switches still show whether they are on.
 *
 * A contrast theme (Windows', or the browser's own colour override) forces every colour the page
 * sets to the theme's few. The switches told on from off by their track's colour alone, black when
 * on and light grey when off; forced, both became the theme's background, with a white thumb on a
 * near-white track: "Record automatically" (on) looked like "Keep tiles updating" (off). The
 * scenario starts a browser of its own with forced colors (Chrome's high-contrast mode, Firefox's
 * colour override set to Always), reads the Options page's switches as painted, and wants an on
 * switch's track to stand out from an off switch's by 3:1 at least, the contrast WCAG asks of a
 * control's state (1.4.11).
 */
import { z } from 'zod';
import { EXTENSION_DIR, launch, openMeeting, probe, waitForExtensionReady } from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';

/** The contrast WCAG 1.4.11 asks of the parts of a control that show its state. */
const STATE_CONTRAST = 3;

const colourSchema = z.array(z.number()).length(4);
const switchesSchema = z.object({
  forcedColors: z.boolean(),
  switches: z.array(
    z.object({
      row: z.string(),
      checked: z.boolean(),
      track: colourSchema,
      border: colourSchema,
      thumb: colourSchema,
    }),
  ),
});
type Colour = z.infer<typeof colourSchema>;

/** WCAG's relative luminance of an sRGB colour, its alpha ignored. */
function luminance([red = 0, green = 0, blue = 0]: Colour): number {
  const linear = (channel: number): number => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/** WCAG's contrast ratio of two colours. */
function contrast(one: Colour, other: Colour): number {
  const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

const rgb = (colour: Colour): string => `rgb(${colour.slice(0, 3).join(', ')})`;

export async function scenarioSwitchesInContrastTheme({ target }: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 129: a contrast theme's forced colors → the Options page's switches still show whether they are on`,
  );
  const url = meetingUrl(target);
  const browser = await launch({ forcedColors: true });
  try {
    await browser.installExtension(EXTENSION_DIR);
    await waitForExtensionReady(browser, url);
    const page = await openMeeting(browser, url);
    const read = switchesSchema.parse(await probe(page, 'options:switches'));
    const on = read.switches.filter((one) => one.checked);
    const off = read.switches.filter((one) => !one.checked);
    for (const one of read.switches) {
      console.log(
        `  ${one.checked ? 'on ' : 'off'} ${one.row}: track ${rgb(one.track)}, border ${rgb(one.border)}, thumb ${rgb(one.thumb)}`,
      );
    }
    const [onTrack, offTrack] = [on[0]?.track, off[0]?.track];
    const apart = onTrack && offTrack ? contrast(onTrack, offTrack) : 0;
    console.log(
      `  forced colors ${read.forcedColors ? 'on' : 'off'}; an on track against an off one: ${apart.toFixed(2)}:1`,
    );
    const problems = [
      ...(read.forcedColors ? [] : ['the Options page is not in forced colors']),
      ...(on.length > 0 && off.length > 0
        ? []
        : ['the Options page shows no switch on and one off']),
      ...(apart >= STATE_CONTRAST
        ? []
        : [
            `an on switch's track stands out from an off one's by ${apart.toFixed(2)}:1, under ${STATE_CONTRAST}:1`,
          ]),
    ];
    if (problems.length > 0) throw new Error(problems.join('; '));
  } finally {
    await browser.close();
  }
}

export const registration = {
  name: '129',
  // After 128: it starts a browser of its own, which leaves the run's browser as it was.
  after: '128',
  scenario: scenarioSwitchesInContrastTheme,
} satisfies ScenarioRegistration;
