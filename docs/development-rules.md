# Development rules

Zen Recorder records meetings that people cannot repeat, so a bug can cost someone a meeting. These
rules keep the code safe to change. [CONTRIBUTING.md](../CONTRIBUTING.md#the-rules) lists them with
the command that checks each one, and says how to set up, run and submit a change;
[architecture.md](architecture.md) says how the pieces fit.

## Write the failing test first

Every change starts with a test that fails. Then write the code that makes it pass, then clean up.

A bug fix starts with a test that reproduces the bug, at the lowest level that can show it:

1. a pure function, such as the lifecycle reducer (`reduceLifecycle`);
2. one module, with its browser APIs faked;
3. the page session (`createPageSession`), which wires the modules together;
4. the end-to-end run in a real Firefox (`pnpm test:e2e`).

A test at the lowest level is fast and points at the cause. Go higher only when a lower test
cannot show the bug, for example when it depends on how Firefox schedules messages. Keep the
output of the failing test: the pull request shows it (see [Prove the change](#prove-the-change)).

Name a test by the behaviour it guards ("a pause survives an encoder restart"), not by an issue
number.

A test has Vitest's 5 seconds, and a busy machine (a full test run, a browser beside it) makes it
many times slower, so keep its work small. A loop over thousands of cases compares plainly and
asserts once at the end, not with a matcher per case. A cost that a whole file shares, such as
Vitest transforming a module graph the first time a test imports it, goes into a `beforeAll` with
a timeout of its own. A test that starts processes (a shell script, git, Node) sets its own
timeout and says why in a comment: its `describe` takes `{ timeout: PROCESS_BUDGET_MS }`
(`scripts/process-budget.ts`). A process start can stall for seconds on a busy runner, Windows
above all, where one Git Bash start took 6.4 s.

A busy machine also stretches the time between two lines of a test. When the state a test checks
lasts only as long as a real timer (a connection down until it reconnects, a download Firefox is
still writing), a stalled test can outlast the timer and find that state gone. Run such a test on
Vitest's fake timers, where time moves only when the test advances it, or let the test end that
state itself (the fake downloads' `holdWrites` and `finishWrites()`).

## Fix a flaky test at its cause

A test that fails now and then is a finding. Nothing retries a failed test, scenario or run, on
your machine or in CI: a retry turns the next real race into a green run that nobody reads.

So far every such failure had a cause, and its fix went there: a test that slept a fixed time
instead of waiting for what it checked, a test that checked a state lasting only as long as a real
timer, a first page opened before Firefox had set up the extension's storage in a new profile, a
Stop pressed before the recording had started, a Pause pressed the moment the page started
recording, before the status card had heard of it, a process start that took 6 seconds on a busy
Windows runner, an end-to-end check that timed what a meeting page saw by the test's own clock
while Firefox held the page for 10 seconds on a canvas snapshot. Each one came with a test that
shows it.

Some causes sit in the machine, not the code. Two runs on one machine started Firefox at the same
time and wanted the same port, so the runs now take a lock and wait for each other (see
[CONTRIBUTING.md](../CONTRIBUTING.md#one-browser-run-at-a-time)). When a failure looks like the
machine's, find what on the machine causes it and fix that.

## Cover all of `src/lib`

`pnpm test:coverage` fails when any statement, branch, function or line under `src/lib` runs in no
test. The threshold is 100 %.

When a branch cannot be reached, remove it. Never exclude it from coverage or mark it with an
ignore comment: code that no test can reach is code nobody knows works.

The thin files in `src/entrypoints/` and `src/wiring/`, and the React UI, are outside `src/lib`.
The end-to-end run exercises them.

## One exported function per file, no classes

Each file under `src/lib` exports one function (types may come with it) and has a test file of the
same name next to it: `parse-settings.ts` and `parse-settings.test.ts`. There are no classes and no
inheritance. `pnpm check:conventions` checks all three. The one class outside `src/lib` is where a
library takes nothing else: Mediabunny accepts a custom video encoder only as a subclass of its
`CustomVideoEncoder`, so `src/wiring/register-watched-video-encoder.ts` holds a shell of one that
hands every call to a closure in `src/lib`, where the logic and its tests are.

The style is functional, without being strict about it:

- Logic is a pure function: data in, data out (`reduceLifecycle`, `parseSettings`).
- State lives in a closure returned by a `create*` factory (`createMixer`, `createSaveQueue`).
- Shared data is not mutated: build a new object instead. Mutating a local value inside one
  function is fine when it makes the code simpler.

## Inject browser APIs as `deps`

Modules never reach for `window`, `document`, `browser.*`, timers or media APIs themselves. They
take what they need as a `deps` argument, so a test can pass a fake. The fakes live in
`src/test/fakes/` and behave as Firefox does, including its odd cases.

The files in `src/entrypoints/` are the only place that passes the real APIs in. Keep them thin:
they wire modules together and hold no logic.

## Parse every untyped input with zod

Anything that comes from outside the module's own code is checked with a [zod](https://zod.dev)
schema before it is used: messages from the page, from a Port or from `postMessage`, storage
contents, popup requests, `JSON.parse` results, data read from a service's page. The parsers live
in `src/lib/protocol/parse-*.ts`; settings go through `parseSettings`.

zod runs in its interpreted mode, where it never builds code from a string. In its default mode
it asks the browser whether it may compile code (`new Function`) when it builds its first object
schema, and compiles its parsers when it may. The recorder runs in the meeting page's own world,
under the page's Content Security Policy: the page sees that attempt even when it is refused, and
its policy can report it to the service. So every entrypoint imports `src/wiring/configure-zod.ts`
before anything else, and a new one must too. `src/wiring/configure-zod.test.ts` loads each
entrypoint and fails when zod calls `Function`, and an end-to-end scenario checks that no fake
meeting page reports code built from a string.

The recorder inside a meeting page can be older than the rest of the extension: it keeps running
across an extension update. So the messages from the page to the extension only ever grow. A new
field gets a zod default and is never required, and no message is renamed or reused for something
else. Test each parser with the previous shape of its message too. An end-to-end scenario updates
the add-on from the previous release in the middle of a call: the recorder that release left in
the page must keep recording, and every call must save one complete file.

## Leave nothing on the meeting page's window

The recorder runs in the meeting page's own world, and so do the page's scripts: whatever the
recorder puts on the page's window, the page can read and change. A recording session kept there
under a name can be stopped by any script of the page, and the settings a library keeps there
change how the recorder parses its messages.

So the recorder keeps its state in closures. The one thing two of its scripts must share, which
one owns the page after the extension was reloaded, goes through an event that the running
recorder answers (`src/lib/page/claim-page-session.ts`), never through a name on the window. zod
keeps its settings and its global registry on `globalThis`; the build gives each bundle's zod an
object of its own instead (`scripts/build/create-private-zod-globals-plugin.ts`), and
`pnpm build` fails when a bundle still reaches one of them through `globalThis`. An end-to-end
scenario checks that a recording page finds neither on its window.

Nor do the recorder's messages go through the window, where every `message` listener of the page
would receive the chunks, the snapshots and the settings. The extension's content script hands the
recorder a `MessagePort` of its own in an event the recorder stops before the page's listeners
(`src/lib/page/create-page-link.ts`, `src/lib/bridge/create-bridge-link.ts`), and both talk over
that port from then on. A recorder from an earlier build, which keeps running across an extension
update, still talks on the window; the content script answers it there, and only there.

What the page can still tell is that its media APIs are hooked: hooks are how the recorder works.

## Never force a type

TypeScript runs in its strictest settings (`tsconfig.json`). On top of that, no code has any of
these, tests and test doubles included:

- type assertions (`value as X`, `as unknown as X`, `<X>value`);
- non-null assertions (`value!`);
- `any`;
- `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck`.

`as const` and `satisfies` are fine. To narrow a wide type, parse it with zod, use a real type
guard (`typeof`, `instanceof`, `in`, or a function that checks and returns `value is X`), or change
the type so the value fits.

Test doubles get there the same way. A module that needs a browser or extension object takes an
interface with only the members it uses, so a test's double fits it as it is. A double for a whole
type that the code passes on (a `runtime.Port`, an `AudioContext`) implements all of it; members
the code never uses throw. A module that takes the page's whole window (`Window & typeof
globalThis`) keeps that type, and its test builds the window from `Object.create(null)` with only
the members the code touches. A test that sends malformed data over a typed channel sends it
through the same object typed for any payload, since that is what crosses the wire, and a test
reads what crossed it with the protocol's own parsers.

`pnpm check:conventions` rejects these in production code, in `scripts/`, and in every test and
test double, naming the file and line of each.
`pnpm compile` (`tsc --noEmit`) must be clean. It checks the folders `tsconfig.json` lists under
`include`, not everything in the working copy, so that files git does not track (scratch scripts,
clones of other projects) stay out without a tracked file naming them. A new top-level folder of
TypeScript goes into that list; `pnpm check:conventions` fails on a tracked TypeScript file
outside it.

## Target Firefox and Chrome from one code base

The extension runs in Firefox 140 or later and the browsers built on it, such as Zen, LibreWolf and
Floorp, and in Google Chrome 147 or later. Both builds come from the same sources: `pnpm build`
makes Firefox's, `pnpm build:chrome` Chrome's. Use the newest APIs of both freely; there is no
fallback for older versions.

Where the two browsers behave differently, the code takes an option, never the browser's name.
`src/lib/platform/get-platform.ts` has one row per browser (what a Port carries, where object URLs
come from, whether the background stops when idle, and so on). The entrypoints and `src/wiring/`
read it once, and `src/lib` gets what it says as options and dependencies, whose tests cover every
value. When a module itself must differ, because it decides what goes into the bundle, it gets a
twin, `<name>.chrome.ts` beside `<name>.ts`, which Chrome's build takes in its place. A new browser
is a new row, not a fork.

When the code relies on how a browser behaves, check it in that browser's source (Gecko,
Chromium) or bug tracker (Bugzilla, the Chromium issue tracker), and say in the comment what you
found and where.

## Keep each service in its own folder

Code that knows about one meeting service (Google Meet, Zoom, Microsoft Teams) lives in
`src/lib/providers/<service>/`, plus its two thin entrypoints and its fake page in
`src/test/fixtures/`. Everything else (the page session, the mixer, the encoders, the bridge, the
background) names no service. A feature added there works for every service.
[architecture.md](architecture.md#meeting-services) describes the contract a service implements.

Read a service's page structure from the live page, in Firefox, and write down the date you
checked it. Saved pages of real meetings hold other people's names: read them for structure and
never commit them.

## Write comments a stranger can follow

A comment says why the code is the way it is, in words that make sense to someone who has only the
repository. It does not point to a private note, a chat or a closed discussion. Where a public
source helps, cite it: a Gecko file, a Bugzilla bug, a specification.

Tracked files hold no personal data, credentials or paths of one machine (`/home/<name>/…`). Use a
placeholder such as `<you>` or `<working copy>`.

## Bundle only libraries under a permissive licence or MPL-2.0

The project is MIT, so a library the extension bundles must be under a permissive licence (MIT,
ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, 0BSD) or under MPL-2.0, never GPL, LGPL or AGPL.
MPL-2.0 is copyleft per file: the library's own files keep it, and the extension around them stays
MIT. Tools that only run at build or test time leave no code in the extension and may be under any
open-source licence.

Every `pnpm build` checks it. The build lists the packages whose code ends up in the extension,
the ones the stylesheet imports included, and fails when one of them is under another licence,
names none, or comes without a licence text. Otherwise it writes the project's `LICENSE` and
`THIRD-PARTY-NOTICES.md` into the extension: each package with its version, its licence and the
licence's text, and where the source of an MPL library is. Those licences ask whoever ships the
code to pass them on. When a package's npm release has no licence file, the build says so: put the
one from the package's repository in
[`scripts/notices/licence-texts/`](../scripts/notices/licence-texts/README.md).

## Keep the build reproducible from its sources

addons.mozilla.org's reviewers rebuild the extension from the sources zip, with the commands of
[`README-REVIEWERS.md`](../README-REVIEWERS.md), and compare their build with the XPI. There must
be no difference. The sources zip holds the files git tracks, minus tests and hidden files, so the
build may read nothing else: no test, nothing under `.github/`, no file git does not know yet.

The popup's and the Options page's CSS is the trap. Tailwind writes a rule for every class name it
finds in the files it scans, and left to itself it scans the whole working copy, so a word in a
test or a doc once added rules to the extension. `src/styles/globals.css` limits it to
`src/entrypoints/` and `src/components/`, without tests: a page or a component in another folder
needs its folder added there.

The build does not depend on the machine either: the same files come out on x86-64 and ARM64, and
with Node 22, 24 or 26. CI's **Reproducible build** job builds the XPI with the Node.js of `.nvmrc`,
as a release is built, rebuilds it from its sources zip with the Node.js the reviewers use, which
`README-REVIEWERS.md` names, and compares. After `pnpm zip` you can run the same check yourself; it
runs the reviewers' `corepack pnpm`, so on Node.js 25 and later install corepack first
(`npm install --global corepack@latest`):

```bash
scripts/release/check-reproducible-build.sh .output/zen-recorder-<version>-firefox.zip \
  .output/zen-recorder-<version>-sources.zip
```

## Keep the test build's code out of a release build

The end-to-end run drives a test build (`pnpm build:e2e`): debug probes that read the extension and
click its popup, and faults that make a save, a stored chunk or a tab's connection fail on cue. A
release build must not ship any of it. Nothing could run it there, but reviewers on
addons.mozilla.org read the shipped code, and every install would carry it.

So test-build code sits behind `import.meta.env.WXT_E2E === '1'`, written with a dot.
`wxt.config.ts` defines it for every build ('1' in the test build, '' otherwise), the bundler
replaces it with that string, and a release build leaves out everything behind it. Written
`import.meta.env['WXT_E2E']`, it is not replaced: the release build looks it up at run time and
ships the code. Code written for the test build alone goes in a module of its own, which
`scripts/release/list-test-build-modules.ts` names, and `pnpm build` fails when a release build
ships code of one of them.

## Fix every Biome finding

Biome formats the code, JSON and CSS, and lints them with its recommended rules
(`pnpm check:lint`, part of `pnpm check`). It lints Markdown and YAML too, but leaves their
formatting alone: pnpm writes `pnpm-lock.yaml` in its own style at every install, Dependabot
writes the workflows' action pins, and the docs keep their tables in the compact form they are
written in by hand. Biome fails a check only on an error: a rule it reports as a warning or an info
prints its finding, and the check passes. So `biome.jsonc` makes every rule it enables an error,
and a finding of any of them fails `pnpm check` and CI:

```text
scripts/ci/make-failure.ts:7:16 lint/style/useTemplate  FIXABLE  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  × Template literals are preferred over string concatenation.
```

`pnpm check:fix` applies the fixes Biome marks safe; for the others, Biome's message says what to
change.

`biome.jsonc` sets the level rule by rule, for each rule whose own level is lower: a level set on a
whole group (`"style": "error"`) would also turn on every rule of the group that is not
recommended. A Biome update can bring a new rule, or lower the level of one, so a unit test
(`scripts/quality/biome-config.test.ts`) reads the level of every rule `biome.jsonc` enables, in
every folder an `overrides` entry covers, and fails, naming each one that is not an error. Set it
to `"error"` in `biome.jsonc`, or turn it off (`"off"`) with the reason in a comment beside it, as
the rules already off have. A Biome rule turned off also leaves `ENFORCED_BY_BIOME` in
`eslint.config.js`, so that the SonarQube rule doing the same check runs again
([Avoid SonarQube's code smells](#avoid-sonarqubes-code-smells)); a unit test fails until it does.

Some rules belong to a domain: Biome turns on the React rules because `package.json` names
`react`, and the test rules because it names `vitest`. Biome lists none of them among the rules it
enables, so `biome.jsonc` names its domains (`linter.domains`), and the test fails when
`package.json` names a package of a domain that list leaves out. Which rules a domain holds, and
each rule's own level, come from `scripts/quality/biome-rules.json`. `pnpm quality:biome-rules`
writes that file from the installed Biome, which tells them only one rule at a time (about 640
`biome explain` runs, too slow for each test run), and the test fails while the file names another
Biome version.

A rule that misreads code outside the part of the tree it is written for is turned off there with
an `overrides` entry and its reason: `noComponentHookFactories` takes a capitalised function
inside another function for a React component, and outside `src/entrypoints/` and
`src/components/`, where the React code is, it finds only test doubles that stand in for a
constructor. The test lints such a function in each of those folders, in a copy of the
configuration, and fails unless Biome reports it there as an error.

## Keep functions small, files short and blocks unrepeated

`pnpm check:quality` measures every function and file and fails when a value crosses its threshold,
unless the baseline of known offenders allows it. The thresholds are in `eslint.config.js`, in
plain numbers:

| Measure | Production code and `scripts/` | Tests, fakes and the e2e harness |
| --- | --- | --- |
| Cognitive complexity (how hard a function is to follow: nesting, breaks in the flow) | 15 | 15 |
| Cyclomatic complexity (independent paths through a function) | 10 | 15 |
| Lines per function | 80 | 160 |
| Lines per file | 400 | 800 |
| Nested `if`/`for`/`while`/`switch`/`try` | 3 | 3 |
| Parameters | 4 | 5 |
| Statements per function | 40 | 60 |
| Nested callbacks | 3 | 5 |
| Conditional operators in one expression | 3 | 3 |
| Cases in a `switch` | 30 | 30 |
| Functions nested in functions | 5 | 5 |
| Two functions with the same body | none | none |
| A string literal repeated three times or more | none | allowed |

Duplicated blocks are measured separately (`.jscpd.json`): a block of 100 tokens over 10 or more
lines that appears twice, in one file or in two, is a clone, and a new clone fails the check.

The numbers come from the rule set SonarQube runs for JavaScript and TypeScript
(`eslint-plugin-sonarjs`, run through ESLint, offline) at SonarQube's defaults where it has them,
and tighter for size: a module here is one function, and most of the long functions are the
`create*` factories, which hold every closure they return. Tests get twice the size limits because a
`describe` callback is a function to these rules. Biome stays the linter and formatter, and Biome's
own complexity rules stay off, so every measure has one implementation and one number. The
duplication threshold is SonarQube's too (jscpd finds the blocks).

The code already over a threshold is listed, with its value, in `quality-baseline.json` (one entry
per file, function and measure) and `.jscpd-baseline.json` (one fingerprint per known clone). An
entry allows that value and nothing above it. A value below its entry, an entry that no longer
matches anything and a known clone gone from the code do not fail: they are slack, which the check
lists, so two pull requests that improve the same function do not conflict over its line of the
baseline. The scheduled **Tight baselines** check (`pnpm check:quality --strict`) fails while there
is slack, and a small pull request then runs `pnpm check:quality --update-baseline`, which
rewrites both files from the current code; every release pull request runs it too. So the
baselines only shrink, a week at a time: between two of those pull requests, a function can grow
back up to its old value without failing. A function is named by the chain of functions around it (`createPageSession > handle >
arrow#2`), not by its line, so edits above it change nothing. Adding an entry by hand is not a
fix; splitting the function is. Neither is an inline ESLint comment (`// eslint-disable-next-line`,
`/* eslint-disable rule */`): ESLint ignores every one (`noInlineConfig` in `eslint.config.js`),
so the finding is still reported, and the check fails on the comment itself (`no-inline-config`)
until it is removed; `--update-baseline` never records one. The baseline, which a reviewer sees
in the diff, is the only way to accept a finding. Biome's own `biome-ignore` comments are
Biome's business and unaffected.

## Import in one direction

`pnpm check:quality` fails on a circular import: two modules that import each other, directly or
through others. dependency-cruiser follows every import of the files in `src/` and `scripts/`
that git tracks or would add, `import type` included, with the rules of `.dependency-cruiser.cjs`,
and the check prints each cycle as the chain of files:

```text
Import rules (.dependency-cruiser.cjs): 1 broken
  no-circular  src/lib/page/reduce-lifecycle.ts → src/lib/types.ts → src/lib/page/reduce-lifecycle.ts
```

Modules in a cycle can be read, tested and loaded only together, and a cycle between a `create*`
factory and a module it returns is easy to add without noticing. The code has none, so there is no
baseline: any cycle fails. Break one by moving what both files need into a module of its own (often
a `types.ts`), so the imports run one way.

The same check fails on a relative or `@/` import that dependency-cruiser cannot resolve
(`not-to-unresolvable`), because it would not see a cycle through it. TypeScript already refuses
an import of a missing file, so this one only fails when dependency-cruiser resolves imports
differently from TypeScript; the fix then belongs in `.dependency-cruiser.cjs`.

## Leave nothing unused

`pnpm check:quality` runs knip (`knip.jsonc`) and fails on a file nothing imports, an export or
exported type nothing imports, a dependency nothing uses, an import it cannot resolve, and a
binary a script calls that no package provides. Unused code is code a reader still has to read,
and an export says "other modules use this", which an unused one gets wrong.

```text
  src/lib/page/reduce-lifecycle.ts:290  throwawayHelper  unused-export  new offender
```

Use it, delete it, or drop the `export` keyword when only its own file uses it. knip finds the
entry points itself (the WXT entrypoints, the tests, the scripts `package.json` runs); something
used in a way it cannot see, such as a script started by its path or a system tool like `ffmpeg`,
goes into `knip.jsonc` with the reason next to it. The generated components in `src/components/ui`
are not checked.

What the code already had when the check came in (mostly exported types) is listed in
`quality-baseline.json`, one entry per file, name and kind (`unused-type`, `unused-export`,
`unused-dev-dependency`, ...), like the other measures. A finding not listed fails; a listed one
that is gone is a "stale entry", slack that `pnpm check:quality --update-baseline` removes, so
the list only shrinks.

## Avoid SonarQube's code smells

`pnpm check:quality` also runs the code-smell and security-hotspot rules SonarQube recommends for
JavaScript and TypeScript (`eslint-plugin-sonarjs`, set up in `eslint.config.js`): a nested
ternary, a regular expression that can backtrack for a long time, `Math.random` where randomness
might matter, a test assertion less specific than it could be. Each one fails with the rule's name:

```text
  src/lib/page/reduce-lifecycle.ts:291  throwawayLabel  no-nested-conditional  new offender
```

What each rule asks for, with examples, is on [rules.sonarsource.com](https://rules.sonarsource.com/javascript/)
(search for the rule's name). Rewrite the code the way the rule's page shows.

The rules are SonarQube's recommended set, applied the way SonarQube applies them, with three
kinds of exception, all listed in `eslint.config.js`:

- Rules SonarSource writes for test code (`prefer-specific-assertions`, `no-trivial-assertions`,
  ...) run on tests only, and every other rule on production code and `scripts/` only.
- Rules for a library run only when `package.json` depends on it (the AWS CDK rules, for
  instance, run only with `aws-cdk-lib`).
- A rule stays off when an enabled Biome rule checks the same thing (`no-unused-vars` is Biome's
  `noUnusedVariables`, for instance, and [every enabled Biome rule is an
  error](#fix-every-biome-finding)), so every problem has one report, and when it misreads this
  project (`no-redundant-optional`, under `exactOptionalPropertyTypes`). A unit test fails when a
  Biome rule named there is turned off, and when SonarSource's metadata disagrees with the lists.

The smells the code already had are in `quality-baseline.json`, one entry per file, function and
rule, like the metrics: a new one fails, and a fixed one is slack, a "stale entry" (or "gone", when
the function still has others of that rule) that `pnpm check:quality --update-baseline` removes.

## Prove the change

Every pull request shows what it changed, with the same check run on the old code and on the new:
for a bug, the reproduction failing before and passing after; for a feature, the behaviour missing
before and present after. [CONTRIBUTING.md](../CONTRIBUTING.md#before-and-after-evidence) says
what that evidence looks like and where it goes.
