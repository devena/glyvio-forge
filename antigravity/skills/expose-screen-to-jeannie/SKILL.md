---
name: expose-screen-to-jeannie
description: "Lets the Jeannie 3.1 operate a plugin screen the user has open: typed actions she runs on it (add a record, set a client, save) with parameters, confirmation before anything that saves, sends or deletes, receipt and undo; the record the screen is about; buttons and data on the cards of the records she cites; and the 'by the Jeannie' mark on rows. Covers your own views (getJeannieScreenContext) and screens you do not own (populateJeannieScreenContext in an interceptor). Use when the user asks the assistant to see, fill in or act on a screen. NOT for a tool that runs without a screen (create-system-tool), one AI call from a screen (use-ai-service) or a conversational agent (create-custom-agent). Requires core 0.14.20+."
---
<!-- Generated from src/skills/expose-screen-to-jeannie/SKILL.md by tools/generate.py. Edit the source, not this file. -->
# Agent Skill: Expose a Screen to the Jeannie

With the Jeannie 3.1 panel open, the assistant reads the screens the user has in view and can run **actions** on the
one in front, the way a click would. The user sees a receipt with "Undo" for each action.

Requires **core 0.14.20 or newer**: check that `plugin/app/@types/glyvio_core.d.ts` declares `JeannieScreenContext`.
If it does not, regenerate the types (`run_helper.sh`); if it is still missing, stop and tell the operator. Do not
redeclare the types locally to get around it.

---

## ✅ What every screen already has (write no code for this)

| Part of the context | Where the core takes it from |
| --- | --- |
| `screen`, `kind`, `title` | the route and the title the user reads |
| `focus` | `routeParams.id` and every `<entity>Id` of the route |
| `filters` | the filter chips (`getActiveFilterChips`), with the chip's text |
| `visible_items` | the rows loaded by the list, up to 50, with the total |
| `actions` of a `SimpleCart` | `add_item` / `remove_item`, when a loaded row has a cart button this cart takes |

`SimpleBatchCart` does **not** get `add_item`/`remove_item`. Add code only for what is missing: the entity of the
record, actions specific to the screen, card buttons.

---

## 📥 Required Input Parameters

1. The screen: your own view, or the route and state of the one you customize.
2. What the assistant should be able to do there, in the user's words.
3. For each action: does it only change what is on the screen, or does it **save, send, delete or call a server**?
   If unclear, treat it as the second kind.

---

## 🧩 1. Your own view

```typescript
export class <Name>Cart extends glyvio_core.SimpleCart<<Name>CartState> {
  /** The entity of `routeParams.id`. Without it the id goes out with no entity. */
  getJeannieFocusEntity(): string {
    return glyvio_structure.AllEntities.<entity>.getStructureName();
  }

  async getJeannieScreenContext(
    state: <Name>CartState,
    context: glyvio_core.JeannieScreenContext,
  ): Promise<void> {
    // SimpleCart only: give the built-in action the words of this screen
    const add = context.actions.find((a) => a.name == glyvio_core.JEANNIE_ACTION_ADD_ITEM);
    if (add) {
      add.label = '$T{<plugin>_jeannie_addItem}';       // "Add to the order"
      add.doneLabel = '$T{<plugin>_jeannie_inOrder}';   // "In the order"
      add.bulkLabel = '$T{<plugin>_jeannie_addItems}';  // "Add the {n} to the order"
    }

    // offer only what the user could click now
    if (!state.allowEdit) {
      context.actions = [];
      return;
    }

    context.actions.push(
      {
        name: 'set_client',
        label: '$T{<plugin>_jeannie_setClient}',
        description: 'Make a client (id of a client) the client of this order.',
        params_schema: {
          type: 'object',
          properties: { id: { type: 'string', description: 'client id' } },
          required: ['id'],
        },
        accepts: ['client'],                             // button on the cards of cited clients
        doneLabel: '$T{<plugin>_jeannie_clientIn}',
        event: { key: 'jeannieSetClient' },
        watch: '<entity>.client',                        // receipt shows before → after
      },
      {
        name: 'save',
        label: '$T{<plugin>_jeannie_save}',
        description: 'Save the order.',
        needs_confirmation: true,
        undo: 'none',
        event: { key: 'save' },                          // the key the Save button already fires
      },
    );
  }
}
```

Handle the event in `events()`, like any other key. The action's parameters arrive merged into `action.data`:

```typescript
if (action.key == 'jeannieSetClient') {
  const client = await glyvio_core.QueryBuilder.getById<glyvio_entity.Client>(
    glyvio_structure.AllEntities.client,
    `${action.data.id}`,
  );
  if (!client) {
    throw new glyvio_core.GlyvioError({ message: '$T{<plugin>_jeannie_clientNotFound}' });
  }
  state.<entity>!.client = client;
  return 'STATE_UPDATE';
}
```

- **Refuse by throwing `GlyvioError`.** The receipt then says it was not done, with your message. A toast followed by
  `'STATE_UPDATE'` is recorded as **done**.
- Setting a field in `events()` does not run `onUpdateState` for it. If the screen recalculates there (prices,
  defaults), call the same method so the result equals the user's own edit.

### Fields of an action (`glyvio_core.JeannieScreenAction`)

| Field | Use |
| --- | --- |
| `name` | stable snake_case name the model calls |
| `label` | short text of the button, receipt and confirmation (`$T{}`) |
| `description` | for the model, in English: when to use it and what each id refers to |
| `params_schema` | JSON schema with `type: 'object'`. The core checks `required` and each property's `type` only: validate the rest in `events()` |
| `event` | `{ key, data? }` the screen receives; default is `name` |
| `needs_confirmation` | asks the user before running |
| `undo` | `'snapshot'` (default), `{ name, params? }` or `'none'`; see below |
| `accepts` | entities whose cited cards get this action as a button; it receives `{ id, entity }` |
| `doneLabel` | the card's text once done |
| `bulkLabel` | with `{n}`: one button that runs it on every cited record. Not offered for actions that ask for confirmation |
| `watch` | state path (without `state.`) whose before → after the receipt shows |

---

## ⚠️ 2. Confirmation and undo (the part that causes damage)

**Without `needs_confirmation` or `undo: 'none'`, the action runs at once, with no question.**

| The action… | Declare |
| --- | --- |
| only changes the screen's state | nothing (`'snapshot'` puts the previous state back) |
| saves, sends, deletes, calls a server or an environment | `needs_confirmation: true, undo: 'none'` |
| is reversed by another action of the same screen | `undo: { name: '<action>', params: { … } }`; add `needs_confirmation: true` if it also writes |

`'snapshot'` only restores the **screen**. It does not undo a record already written or a message already sent, yet
the receipt would offer "Undo". Undo is refused when the user changed the screen after the action, and stops
being available when the screen closes.

`undo: 'auto'` belongs to the cart's `add_item`/`remove_item`; do not use it in your actions.

---

## 🧩 3. A screen you do not own

In the interceptor of the target (the `create-*-interceptor` skill of its family), declare the action in
`populateJeannieScreenContext` and handle its key in `onEvent`:

```typescript
async populateJeannieScreenContext(
  state: <TargetState>,
  context: glyvio_core.JeannieScreenContext,
): Promise<void> {
  context.actions.push({
    name: '<plugin>_apply_discount',
    label: '$T{<plugin>_jeannie_applyDiscount}',
    description: 'Apply a discount percentage to every line on the screen.',
    params_schema: {
      type: 'object',
      properties: { percent: { type: 'number', description: '0 to 100' } },
      required: ['percent'],
    },
    event: { key: '<plugin>.jeannie.applyDiscount' },
  });
}

async onEvent(state: <TargetState>, key: string, data: unknown): Promise<void> {
  if (key != '<plugin>.jeannie.applyDiscount') return;
  const percent = Number((data as { percent?: unknown } | undefined)?.percent);
  if (!(percent >= 0 && percent <= 100)) {
    throw new glyvio_core.GlyvioError({ message: '$T{<plugin>_jeannie_invalidPercent}' });
  }
  // change `state` here
}
```

It runs after the view's own `getJeannieScreenContext`. Change `context` in place, prefix the action name and the
event key with your plugin, and do not remove or rename actions of others. The event key must **not** start
with `_` (reserved keys never reach `onEvent`).

---

## 🧩 4. Cards and mark

**Data for the card of a cited record.** The screen in front gives plain data; the entity modal that draws the card
reads it:

```typescript
// the screen (e.g. the order): its price list
async getJeannieCardData(state: <Name>CartState): Promise<Record<string, unknown> | undefined> {
  const priceListId = state.<entity>?.priceListId;
  return priceListId ? { priceListId: `${priceListId}` } : undefined;
}

// the entity modal of the cited record (extends SimpleEntityModal)
async loadLinkCard(state: <Entity>EntityModalState, item: glyvio_entity.<Entity>): Promise<void> {
  const priceListId = state.linkCardScreenData?.priceListId;
  if (typeof priceListId != 'string') return;
  // read what the card needs and keep it in `state`
}
```

`getDesignForLinkCard(state, item)` of that modal then draws the body of the card. Without an entity modal, the record
has no card. `linkCardScreenData` is undefined when the card is drawn elsewhere (e.g. the internal chat).

**"By the Jeannie" mark on a row.** Where the cart draws the row:

```typescript
const badge = glyvio_core.jeannieRowBadge(state, item.id); // undefined when she did not add it
if (badge) children.push(badge);
```

The id is the `entityId` of the row's cart button. Only `add_item` marks by itself; an action of yours that
adds a row marks it in its event:

```typescript
state.jeannieMarks = glyvio_core.jeannieAddMark(state.jeannieMarks, { entityName: '<entity>', entityId: id });
```

If the screen saves and stays open, call `this.clearJeannieMarks(state)` after saving.

---

## 🕰️ 5. Screens with the old context

`getJeannieContext(state)` and the interceptors' `populateJeannieContext(state, context)`
(`CoreJeannieContext`: `{ text, viewName, jsonData, actions: { key, description }[] }`) still work: the text goes along
and each old action becomes a new one. Leave existing ones in place, but write new code with the contract above.

**Check old actions that write.** They have no parameters and no confirmation, so one that saves now runs
at once. Replace it on the screen:

```typescript
context.actions = context.actions.filter((a) => a.name != 'save');
// then push the typed `save`, with needs_confirmation and undo: 'none'
```

---

## 🚫 Rules

1. Globals only (`glyvio_core.*`); no `any`, no local copies of the types.
2. Anything that saves, sends or deletes: `needs_confirmation: true` and `undo: 'none'`.
3. Offer an action only when the user could do the same on the screen now (same permission and edit conditions), and
   check again in the event.
4. Reuse the screen's own event or method instead of a second implementation of the same rule.
5. Do not override methods marked `@internal` (`fillJeannieScreenContext`, `jeannieBuiltinAction`, …) and do not
   send the `_…JEANNIE…` keys yourself: the app does it.
6. `context.extra` goes to the AI model: small, only what helps decide an action, never secrets or personal data the
   screen does not show.
7. `label`, `doneLabel`, `bulkLabel` and error messages are `$T{}` keys in every `.arb`
   (`antigravity/rules/references/i18n.md`). Keep the literal `{n}` in `bulkLabel`.

---

## ✅ Completion Checklist

- [ ] `.d.ts` declares `JeannieScreenContext`; `pnpm build` passes
- [ ] `getJeannieFocusEntity` set when the route has `id`
- [ ] Every writing action asks for confirmation, including those from the old context
- [ ] Refusals throw `GlyvioError` with a translated message
- [ ] No action is offered in read-only mode or without permission
- [ ] With operator approval, in a **test company** with the Jeannie 3.1: ask for the action in the panel and check the
      screen, receipt and undo; ask to save and check that it asks first. The target app must run core 0.14.20+
