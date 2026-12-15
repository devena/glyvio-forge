---
name: create-guided-tour
description: "Creates a guided tour (\"Fazer juntos\", \"Me ajude\", passo a passo, treinamento, apresentação de tela) over existing Glyvio screens: an overlay that highlights one menu item, button, field, list row or dialog button at a time and walks the user through a real flow (open the screen, fill each field, pick a record in the search window, create one when the list is empty, save, find the record in the list, delete). Declared as code in the plugin app layer and started by a button with the `_START_TOUR` action, on the plugin's own screen or added to another plugin's screen through an interceptor; the interceptor can also continue the tour after a save and point at the exact row that was created. Angular host only. Not for a modal with its own steps (create-wizard-modal) nor for the first-access setup (register-welcome-step)."
---
<!-- Generated from src/skills/create-guided-tour/SKILL.md by tools/generate.py. Edit the source, not this file. -->
# Agent Skill: Create a Guided Tour

A guided tour runs **on top of the real screens**. Each step shows a card with a text and, optionally,
cuts a hole in a dark layer around **one target** (a menu item, a button, a field, a list row, a dialog
button). The highlighted target stays usable: the user types in the field, opens its search, clicks the
button. Nothing is simulated and nothing is filled for the user.

| Need | Use |
| --- | --- |
| Teach a flow over screens that already exist (create a client, an order, a task) | **this skill** |
| A modal that is itself a sequence of steps (stepper, validation per step) | `create-wizard-modal` |
| Ask each user for something once, on first access | `register-welcome-step` |
| End-user documentation | `generate-plugin-docs` |

**Where it runs.** Only the Angular host has the tour engine. It announces it in
`globalThis.__GLYVIO_HOST_FEATURES` (a list that contains `'tour'`). The Flutter app and an older
Angular ignore `_START_TOUR`: the plugin must **hide the button** there (rule 1).

**The tour is code.** The definition is a plain object in `plugin/app`, versioned and released with the
plugin; its texts are `$T{}` keys of the plugin's `.arb`. Changing a tour means releasing the plugin.

**Not available yet** (do not promise it): a catalogue of tours published by the manifest (`data.key`
answers `tour_not_found`), a tour of one plugin overriding another's, the Jeannie offering a tour,
a "help" button added by the host, starting a tour by itself on first access, recording a tour by
clicking, and a step that waits for a kanban card to be dragged.

---

## 📥 Required Input Parameters

1. **The flow**, in the user's words: where it starts (menu or screen), what is done on each screen,
   where it ends. Write it as a numbered list of steps before writing any code.
2. **The screens** involved, by type and path (`PAGE /task-table`, `MODAL /task-edit`,
   `SIDEBAR /task-view`...) and who owns them (this plugin, another plugin, the core).
3. **Real data**: does the flow save a record? Then the tour texts say so, and the flow either ends by
   deleting it or tells the user the record stays.
4. **Where the button goes** (which screen's app bar, list buttons, empty state) and its label.
5. **Plugin namespace** (prefix of the keys and of the `.arb` texts).

---

## 🚫 Rules

1. **Host gate.** Show the button and run any tour hook only when the host announces `'tour'`
   (`hostSupportsTour()` in the template). Without it every hook returns on its first line: no button,
   no state change, no search applied.
2. **Never break the screen.** Every hook that exists only for the tour runs inside `guard` (sync) or
   `guardAsync`: an exception is logged and swallowed. A tour is help; the screen must open, list and
   save exactly as before.
3. **`noInteropData: true`** on the `_START_TOUR` action. Without it the host evaluates `{{...}}` found in
   the texts as expressions.
4. **Texts are `$T{}` keys**, in every language the plugin ships (`pt_BR` and `en_US` at least). Never a
   literal text in the definition: the buttons of the card follow the user's language and a fixed
   Portuguese text next to "Next" and "Exit" is a defect. A value inside a text goes as a parameter,
   `$T{ns_tour_row_text name="..."}`, with `"`, `{` and `}` replaced in the value.
5. **One target per step**, by the names the screen really uses (see *Discovering the names*). Never by
   position, by visible text or by a CSS class.
6. **Every required field of a form has a step before the save step**, in the order of the form. A
   skipped required field means the user reaches "Save" and cannot save. Check the form's required
   fields; do not assume.
7. **A record search field** (the field with a magnifier that opens a search window) gets `sub` for the
   search window and for the create window behind its "+", and `empty` on the search sub-step, so the
   tour also guides the user when there is nothing to pick. Say in the `empty` text that the record
   created there **stays** in the system.
8. **A field that depends on another** (status depends on type) gets `needs` on the first one, so "Next"
   waits until it is filled.
9. **`advance`**: `click` when clicking the target is the natural continuation (a "New" button, a row that
   opens the sidebar, a delete button); `screen` when the step ends with the screen closing (save);
   `next` (default) for fields and explanations. `click` needs a target; `screen` is not allowed on the
   last step: end with a step without target ("Pronto!").
10. **A row step whose click opens the sidebar uses `advance: 'click'`.** With `next`, the open sidebar is
    a window above the step and "Next" stays disabled until the user closes it.
11. **Never point at a specific record by guessing.** `row: 'first'` is the first row drawn, whatever it
    is. To point at the record the user just created, the plugin marks its row (`design.key`) through
    the table interceptor (pattern C).
12. **The plugin code never writes data for the tour.** The user does every save and every delete through
    the screens. The only state the tour code changes is the list's search text (pattern C).
13. **Limits** (the host rejects the whole tour otherwise): `key` `^[a-z0-9-]{1,48}$`; step `id`
    `^[a-z0-9-]{1,32}$`, unique; 1 to 30 steps; title up to 80 characters, text up to 600 (after
    translation); up to 4 `sub` per step; `path` starts with `/` and has no record id.
14. **Keys are stable.** `key` identifies the tour; raise `version` when the tour changes enough to be
    shown again to someone who finished it.

---

## 📐 The Definition

```ts
const TOUR = {
  key: 'ns-task-create',            // ^[a-z0-9-]{1,48}$
  title: '$T{ns_tourTask_title}',
  summary: '$T{ns_tourTask_summary}', // optional, up to 200
  version: 1,                        // optional, default 1
  steps: [ /* 1..30 steps */ ],
};
```

**Step**

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | `^[a-z0-9-]{1,32}$`, unique in the tour |
| `title` | `$T{}` | optional |
| `text` | `$T{}` | required; bold, italic, code and lists render; links and images are removed |
| `screen` | `{ type, path, open? }` | where the step happens; `type`: `PAGE`, `MODAL`, `SIDEBAR`, `CART`, `SIDE_PANEL`. `open: true` (PAGE only) opens the page when it is not open |
| `target` | one of the targets below | omit for a centred card (introduction, conclusion) |
| `advance` | `'next'` \| `'click'` \| `'screen'` | default `next` |
| `placement` | `'auto'` \| `'top'` \| `'bottom'` \| `'left'` \| `'right'` | default `auto` |
| `sub` | up to 4 sub-steps | needs `screen` on the step (see below) |
| `needs` + `needsText` | `{ field }` + `$T{}` | "Next" waits until that field of the step's screen is filled |

**Targets** (exactly one key per target)

| Target | Points at | Found in the page by |
| --- | --- | --- |
| `{ menu: '<menu id>' }` | a menu item (the collapsed menu is opened by the tour) | the menu id registered by the plugin |
| `{ action: '<key>' }` | a button | its `action.key` (`new`, `save`, `add`, `confirmDelete`...) |
| `{ key: '<key>' }` | any widget with a `design.key`, including a row marked by the plugin | `design.key`; `_overflow` is the "more actions" button of a list of buttons |
| `{ field: '<name>' }` | a form field | its field name, e.g. `state.task.name` |
| `{ row: 'first' \| 'any' }` | the first row drawn / the area of the rows | table, list, grid, kanban cards, rows of a search window |
| `{ dialog: 'confirm' \| 'cancel' }` | a button of the confirmation dialog that is open | |
| `{ shell: 'menu' \| 'jeannie' \| 'search' \| 'company' }` | a part of the app frame | |
| `{ screen: true }` | the whole screen of the step | |

**Sub-step** — what the card shows while a window that the step's target opened is on top (the search of
a record field, the create form behind its "+"). It has no number, no "Next" of its own, and the step goes
on when the window closes.

```ts
{
  screen: { type: 'MODAL', path: '/task-type-entity' }, // a window opened by the user; never `open`
  title: '$T{...}',                                     // optional
  text: '$T{ns_tourTask_type_search}',
  target: { row: 'any' },
  // Only on a `row` target: shown when the list is loaded and has no row.
  empty: { text: '$T{ns_tourTask_type_empty}', target: { action: 'add' } },
}
```

A window that the step does **not** declare stays fully usable, the card moves aside with "Finish in this
window to continue", and "Next" is disabled until it closes. Declare the windows the flow really goes
through; the rest is handled.

**Errors.** `_START_TOUR` answers at once. An invalid definition answers `tour_invalid` with the reason and
the step (`step_target: nome`, `click_without_target: nova`, `screen_advance_on_last_step: gravar`,
`sub_without_screen: tipo`...): the whole tour is rejected, never a part of it.

---

## 🔎 Discovering the Names

Never guess a path, a field name or an action key. In this order:

1. **The bridge** (`test-plugin-browser`): open the screen, call
   `window.__GLYVIO_AI__.describeCurrentScreens()` for the open screens (type, path, callback id), then
   `describeScreen(callbackId)` for that screen's fields (`name`, `required`) and buttons (the action
   key). `listRoutes()` lists every route.
2. **The page itself**: buttons and widgets carry `data-gv-key`, fields carry `data-field-name`, screens
   carry `data-gv-screen`.
3. **The source** of the screen (this plugin, another plugin, or the core screens of
   `intercept-core-screen`), to confirm which fields are required (rule 6).

---

## 🧩 Delivery Patterns

### Common code (one file, e.g. `plugin/app/src/tours/tour_support.ts`)

```ts
const TOUR_HOST_FEATURE = 'tour';

/** The host announces the tour engine? Anything odd in the global means "no". */
export function hostSupportsTour(): boolean {
  try {
    const features = (globalThis as { __GLYVIO_HOST_FEATURES?: unknown }).__GLYVIO_HOST_FEATURES;
    return Array.isArray(features) && features.includes(TOUR_HOST_FEATURE);
  } catch {
    return false;
  }
}

function logTourError(where: string, error: unknown): void {
  try {
    const c = (globalThis as { console?: { warn?: (...args: unknown[]) => void } }).console;
    c?.warn?.(`tour: ${where} failed, going on without the tour`, error);
  } catch {
    // nothing to do
  }
}

/** Runs [fn] only on a host with the tour engine; any exception is logged and swallowed. */
export function guard(where: string, fn: () => void): void {
  try {
    if (hostSupportsTour()) fn();
  } catch (error) {
    logTourError(where, error);
  }
}

export async function guardAsync(where: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    if (hostSupportsTour()) await fn();
  } catch (error) {
    logTourError(where, error);
  }
}

/** The action that starts [tour]. */
export const startTourAction = (tour: object): glyvio_core.Action =>
  new glyvio_core.Action({ key: '_START_TOUR', data: { tour }, noInteropData: true });

/** A value inside `$T{key name="..."}`: no quote and no brace. */
export const tourParam = (value: string): string => value.replace(/["{}]/g, "'");
```

### A. Button on a screen of this plugin

Put the button in the screen's design only when `hostSupportsTour()`; its action is `startTourAction(TOUR)`
directly — no `onEvent` needed.

### B. Button on a screen of another plugin or of the core

Write the screen's interceptor (`create-table-page-interceptor`, `create-edit-modal-interceptor`... —
`intercept-core-screen` lists the ready-made screens), add the button in `getDesign` inside `guard`, and
enqueue the tour in `onEvent`:

```ts
const BUTTON_KEY = 'ns.tour.start';

export class NsTaskTourTablePage extends glyvio_core.TaskTablePageInterceptor {
  getListenerId(): string {
    return 'ns_TaskTourTablePage';
  }

  getDesign(_state: glyvio_core.TaskTablePageState, design: glyvio_core.SimpleTablePageDesign): void {
    guard('getDesign', () => {
      const appBar = design.appBarDesign as glyvio_core.SimpleAppBarDesign | undefined;
      appBar?.putButtonOn(
        new glyvio_core.ActionButtonDesign({
          key: BUTTON_KEY,
          type: 'SECONDARY',
          iconName: 'sax_linear_message_question',
          title: '$T{ns_tourTask_button}',      // "Fazer juntos"
          tooltip: '$T{ns_tourTask_tooltip}',
          action: new glyvio_core.Action({ key: BUTTON_KEY }),
        }),
        0,
      );
    });
  }

  async onEvent(_state: glyvio_core.TaskTablePageState, key: string): Promise<void> {
    await guardAsync('onEvent', () => {
      if (key === BUTTON_KEY) this.getView().enqueueAction(startTourAction(TOUR_CREATE));
    });
  }
}
```

Register the interceptor in `plugin/app/src/index.ts` like any other.

```ts
const lookup = (name: string, search: string, create: string): object[] => [
  {
    screen: { type: 'MODAL', path: search },
    text: `$T{ns_tourTask_${name}_search}`,
    target: { row: 'any' },
    empty: { text: `$T{ns_tourTask_${name}_empty}`, target: { action: 'add' } },
  },
  { screen: { type: 'MODAL', path: create }, text: `$T{ns_tourTask_${name}_create}`, target: { action: 'save' } },
];

const TOUR_CREATE = {
  key: 'ns-task-create',
  title: '$T{ns_tourTask_title}',
  steps: [
    { id: 'intro', title: '$T{ns_tourTask_intro_title}', text: '$T{ns_tourTask_intro_text}' },
    { id: 'new', text: '$T{ns_tourTask_new}', screen: { type: 'PAGE', path: '/task-table' },
      target: { action: 'new' }, advance: 'click' },
    { id: 'name', text: '$T{ns_tourTask_name}', screen: { type: 'MODAL', path: '/task-edit' },
      target: { field: 'state.task.name' } },
    { id: 'type', text: '$T{ns_tourTask_type}', screen: { type: 'MODAL', path: '/task-edit' },
      target: { field: 'state.task.type' }, sub: lookup('type', '/task-type-entity', '/task-type-edit') },
    { id: 'status', text: '$T{ns_tourTask_status}', screen: { type: 'MODAL', path: '/task-edit' },
      target: { field: 'state.task.status' },
      sub: lookup('status', '/task-type-status-entity', '/task-type-status-edit'),
      needs: { field: 'state.task.type' }, needsText: '$T{ns_tourTask_status_needs}' },
    { id: 'save', text: '$T{ns_tourTask_save}', screen: { type: 'MODAL', path: '/task-edit' },
      target: { action: 'save' }, advance: 'screen' },
    { id: 'done', title: '$T{ns_tourTask_done_title}', text: '$T{ns_tourTask_done_text}' },
  ],
};
```

### C. The plugin continues the tour after the save (point at the created record)

A tour cannot know which record the user created. The interceptors can:

1. The button **arms** a flow (module state with a timestamp, discarded after ~15 minutes or when the
   table opens again) and starts tour A, which ends with a step without target.
2. The edit interceptor's `onSave` keeps the id and the name of the **new** record (no `routeParams.id`),
   only while the flow is armed. Closing without saving never calls `onSave`, so nothing continues.
3. The table interceptor's `getDesignForRow` is called for every row read from the database: when the
   row is the kept record, set `design.key = 'ns.tour.row'`. That call is also the proof that the save
   happened — enqueue, once, an action of your own that sets `state.text` to the name and calls
   `this.getView().callRefreshState()` in `onEvent` (so the row is on screen), and then
   `startTourAction(tourB(name))`.
4. Tour B starts with `{ key: 'ns.tour.row' }`, `advance: 'click'` (the click opens the sidebar), and
   goes on with the sidebar's buttons (`{ key: '_overflow' }`, `{ action: 'confirmDelete' }`) and
   `{ dialog: 'confirm' }`.

`getDesignForRow` runs for every row: keep its common path a single comparison
(`if (!flow.candidate) return;`) before `guard`.

---

## 🧪 Testing

1. `pnpm pretty && pnpm lint && pnpm build`.
2. With the local bundle (`test-plugin-browser`), validate the definition before clicking anything:
   `window.__GLYVIO_AI__.startTour(TOUR)` answers the same `tour_invalid` reason the button would get.
   `getTourState()` tells the current step, `targetState` (`found`, `searching`, `missing`) and the
   window on top; `stopTour()` ends it.
3. Walk the whole tour through the button, **at 1280×800 and at 390×844**, reading a screenshot of
   every step: the card is in the user's language, the target is highlighted (`targetState: 'found'`),
   the highlighted field accepts typing, "Save" really saves.
4. Walk the record search steps **with** records (pick one) and, if you can do it without leaving data
   behind, **without** (the `empty` text and the "+").
5. Leave the tour in the middle (Exit), close a window halfway, go Back: the screen keeps working.
6. Check that the button **does not appear** when the host has no tour engine (the Flutter app, or a
   test page where `__GLYVIO_HOST_FEATURES` lacks `'tour'`) and the screen works as before.
7. Delete every record the test created and say so in the report.

---

## ✅ Checklist

- [ ] Flow written as steps and agreed before coding; every required field has a step before "Save".
- [ ] Paths, field names and action keys taken from `describeScreen` or the source, none guessed.
- [ ] `hostSupportsTour()` gates the button and every hook; `guard`/`guardAsync` around each one.
- [ ] `_START_TOUR` with `noInteropData: true`; all texts are `$T{}` in every `.arb` of the plugin.
- [ ] Record search fields have `sub` (search + create) and `empty`; dependent fields have `needs`.
- [ ] `advance: 'click'` on buttons and rows that open the next screen; `screen` only before a final step.
- [ ] Texts warn when the user creates real data, and the flow ends by deleting it or says it stays.
- [ ] Walked end to end at 1280×800 and 390×844, screenshots read, nothing left behind.
- [ ] Button absent and screen intact on a host without `'tour'`.
