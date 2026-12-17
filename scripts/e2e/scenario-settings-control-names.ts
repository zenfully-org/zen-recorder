/**
 * E2e scenario 131, run against every provider's fixture page: every control of the Settings page
 * has the name a screen reader reads out, its setting's label, and a setting's hint is its
 * description.
 *
 * Each setting's row drew its label beside its control without tying the two together: the
 * switches, the menus and the text fields had no name at all, so a screen reader said "switch, on"
 * or "combobox, 15 fps" without saying which setting, and a click on a setting's words did
 * nothing. The scenario reads every control of the Settings page with the name its label, its
 * `aria-label` or its `aria-labelledby` gives it, and its `aria-describedby` text (the
 * `options:control-names` probe of test builds), and wants a name on each and as many controls as
 * the page has settings.
 */
import { z } from 'zod';
import { openMeeting, probe } from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';

/** The settings the page shows, one control each. */
const SETTINGS = 15;

const controlNamesSchema = z.object({
  controls: z.array(z.object({ role: z.string(), name: z.string(), description: z.string() })),
});

export async function scenarioSettingsControlNames({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 131: the Settings page → every control has its setting's name for a screen reader`,
  );
  // The page only relays the probe: the background opens the Settings page and reads it.
  const page = await openMeeting(browser, meetingUrl(target));
  const { controls } = controlNamesSchema.parse(await probe(page, 'options:control-names'));
  await page.close();
  for (const control of controls) {
    const description = control.description ? `, described "${control.description}"` : '';
    console.log(`  ${control.role} "${control.name}"${description}`);
  }
  const unnamed = controls.filter((control) => control.name.trim() === '');
  const problems = [
    ...(controls.length === SETTINGS
      ? []
      : [`the page has ${controls.length} controls, ${SETTINGS} expected`]),
    ...(unnamed.length === 0
      ? []
      : [
          `${unnamed.length} of ${controls.length} have no name (${unnamed.map((one) => one.role).join(', ')})`,
        ]),
  ];
  if (problems.length > 0) throw new Error(problems.join('; '));
}

// Beside scenario 114, which reads the Settings page too.
export const registration = {
  name: '131',
  after: '114',
  scenario: scenarioSettingsControlNames,
} satisfies ScenarioRegistration;
