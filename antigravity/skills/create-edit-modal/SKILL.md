---
name: create-edit-modal
description: "Generates a standard entity creation/modification form inside a modal, with input validation, saving routines, routing, and custom interceptor hooks."
---
<!-- Generated from src/skills/create-edit-modal/SKILL.md by tools/generate.py. Edit the source, not this file. -->
# Agent Skill: Create Custom Edit Modal View in Glyvio

> **Jeannie on this screen:** the core already gives her the title, record, filters and rows. To let her act here (fill in fields, save), use the skill `expose-screen-to-jeannie`; actions that save, send or delete must ask for confirmation.

> **Padrão visual moderno:** monte o conteúdo com `glyvio_core.ui` e `SurfaceDesign`/`StackLayoutDesign`/`GridLayoutDesign`
> (guia `antigravity/rules/references/modern_layout.md`): cuidado com a ordem do `padding` (CSS nos modernos, LTRB nos antigos), spans
> responsivos no grid, cor por nome + `variant`, textos com chave ICU (`antigravity/rules/references/i18n.md`) e prints em 1440×900 e 390×844.

This document defines a structured AI agent skill. Other AI coding agents or developers can load and execute this skill to generate a fully functional edit modal view (extending `SimpleEditModal`) within a Glyvio plugin project.

---

## 🎯 Skill Metadata

- **Name**: `create_edit_modal`
- **Description**: Generates a standard entity creation/modification form inside a modal, with input validation, saving routines, routing, and custom interceptor hooks.
- **Audience**: AI agents or developers with write access to a Glyvio plugin codebase.

---

## 📥 Required Input Parameters

To run this skill, the agent must obtain or ask for the following inputs:

1. **Entity Name** (e.g., `Product`, `Customer`): The name of the model in `glyvio_entity.*` to create or update.
2. **Plugin Namespace** (e.g., `my_plugin`): The namespace registered for the plugin.
3. **Route Path** (e.g., `/custom-product-edit`): The URL path for the modal (must start with `/` and be a single word/slug).
4. **Form Fields**:
   - **Field name** (e.g., `name`, `price`, `active`).
   - **Field type** (e.g., `string` -> `StringTextfieldDesign`, `boolean` -> `BooleanTextfieldDesign`, `decimal` -> `DecimalTextfieldDesign`).
   - **Label** (e.g., `Product Name`, `Active Status`).
   - **Is Required?** (e.g., `true` or `false`).
5. **Route Permission** (e.g., `glyvio_permissions.view_product_edit_modal`): The permission constant required to access the modal.

---

## 🚫 Environment Constraints & Rules

The executing agent MUST strictly adhere to these rules:

1. **No External Imports for Glyvio Globals**: Glyvio classes, decorators, services, and entities are injected globally at runtime. Do NOT import them from core packages.
   - _Example:_ Use `new glyvio_core.FormSectionDesign(...)`, NOT `import { FormSectionDesign } ...`
2. **Entity Path and Naming**: All database schema properties should refer to the global structure mapping `glyvio_structure.AllEntities.<entityCamelCase>.<field>`.
3. **Modal Closing**: Always close the modal using `this.popModal(...)` after completing the saving/cancel workflow.
4. **No any or force cast**: Do not use `any` or force cast to `any` to resolve type errors. Find another way to solve the problem.
5. **`events()` — EventReturn rule**: Every new `action.key` handler added to `events()` **must** return `'STATE_UPDATE'` when it mutates state properties directly. Use `'STATE_FREEZED'` only for navigation actions (`pushPage`, `pushModal`, `popModal`). Never return `undefined` from a newly added key — that is a silent no-op.
6. **Interpolation syntax — use the correct prefix for each type**:
   - `$S{...}` → String/text values.
   - `$D{...}` → **DateTime only**. NEVER use for Decimal or numeric fields.
   - `$N{...}` → Decimal/Number (counts, amounts, any `Decimal` type).
   - `$T{...}` → Translation/i18n key.
7. **Attachments section — all 4 pieces are required together, never just some (NON-NEGOTIABLE)**: If the modal embeds an `AttachmentsEditSectionRoute` (via `glyvio_core.RuleSectionDesign.fromRoute(...)`) in deferred mode (`saveOnlyOnAction: true`), the host modal itself — not just the section — must ALSO wire the file-picker callback and the save-time flush. Forgetting any one of these four leaves uploads silently broken or never persisted:
   1. `implements glyvio_core.AttachmentExtensionDelegate<<EntityName>EditModalState>` on the class declaration.
   2. `this.extensionsManager.registerAttachment(this);` in the constructor.
   3. `async attachmentOnFilesUploaded(state, files, extras) { await glyvio_core.AttachmentsEditSection.setTempAttachments(this, '<sectionIdentifier>', state, files); }` — forwards uploads picked via the section's own "+" button into its temp state. The `'<sectionIdentifier>'` string must match the `sectionIdentifier` used when embedding the section in `getDesign`.
   4. In `actionSave` (or whichever method persists the entity) — after `entityService.saveList(...)`, flush the section's pending changes:
      ```typescript
      const changes = await glyvio_core.AttachmentsEditSection.getChanges(this, '<sectionIdentifier>', state);
      if (changes) {
        changes.entityId = state.<entityNameCamelCase>!.id;
        await glyvio_core.AttachmentsEditSection.saveEntities(changes);
      }
      ```
   - See the full "Attachments Section (optional)" recipe below for the matching `initState` seed and `getDesign` embedding — all four pieces plus the seed/embed must be present together for attachments to work end-to-end.
8. **Favorite-star button is automatic**: `SimpleEditModal` does not override `getFavoriteButtonEnabled()`, so it inherits `CoreView`'s default (`true`) — every edit modal already gets a "favorite this screen" star button injected into `design.appBarDesign.favoriteButton` automatically. Do not set `appBarDesign.favoriteButton` yourself. If this particular modal is never meant to be favorited (e.g. it only ever opens as a step embedded in another flow), override `getFavoriteButtonEnabled(): boolean { return false; }` on the modal class — don't wire anything to enable it, there is nothing else to configure.
9. **`ChoiceMultipleTextfieldDesign` has a confirmed add-after-selection bug — think twice before using it for an editable multi-select**: the underlying Flutter widget's duplicate check indexes the selection list as if it were a `List<Map>` when it is actually `List<String>`, so **adding an item throws once the selection already has 1+ items** — the user can remove items freely but can never add another after the first. This is a framework bug, not a plugin bug, and there is no app-layer workaround. If the field is genuinely meant to be edited back and forth (not just filled once), warn the user of this limitation or prefer an alternative (`EntityAutocompleteMultipleTextfieldDesign` if the options can be modeled as a pseudo-entity, or individual toggle buttons). See `component_catalog_full.md`'s `ChoiceMultipleTextfieldDesign` entry for the confirmed root cause.
10. **Tabbed sections (`showSectionsInTabs`) — optional, use only for multi-section forms**: `SimpleEditModalDesign.showSectionsInTabs?: boolean | string` switches `sectionsDesign` from one continuous scroll into a tabbed layout. Every section in `sectionsDesign` needs a `key` (they already do — see rule about the blueprint). By default each section becomes its own tab, titled from that section's own `appBarDesign`. Use `design.tabsDesign?: SimpleCartTabGroupDesign[]` (`{ title: string; sectionKeys: string[] }`) to group multiple section keys under one custom-titled tab instead. Use `design.pinnedSectionKeysTop?: string[]` / `design.pinnedSectionKeysBottom?: string[]` to keep specific section keys (e.g. a summary banner) rendered above/below the tabs on every tab, instead of living inside one — a key can be pinned Top or Bottom, never both, and a pinned key must not also appear in `tabsDesign`. Only turn this on when the form genuinely has multiple distinct sections/steps worth separating — a single-section form should leave `showSectionsInTabs` unset. See "Optional: Tabbed Sections" below for a full example.
11. **New records require `userGroupId` (NON-NEGOTIABLE)**: `FormEntityLayoutDesign` must keep `actionKeyChangeUserGroup` and `events()` must assign its value. Before saving a new entity, ensure that `userGroupId` is present and authorized; if the entity is derived from an owner, inherit the owner's group. Do not save an unscoped entity, trust an arbitrary route/action value, or overwrite the group on a normal update.
12. **Required fields and validation — declare, don't hand-roll**: put `required: true` (and optionally `helperText: '...'`) on the field design; the core adds the " *" to the label and draws the helper line. In the save handler call `if (!(await this.validateForm(state))) return 'STATE_UPDATE';` — it flags every empty required field, every text longer than its field's `maxLength`, every field already showing an explicit `errorText`, and whatever `getFieldErrors(state)` returns (rules like e-mail format), shows the errors under the fields, focuses the first one and shows a toast. For a length limit put `maxLength: N` on the `StringTextfieldDesign` (the app blocks typing past it and shows a counter). Do not use the deprecated `StringTextfieldDesign.isTooBig/isTooShort`, nor the old `errorText: TextFieldDesign.isRequired(state, ...)` (it only paints the field red from the moment the modal opens and never blocks saving), and do not append `*` to labels yourself. Mark `required` only what is really mandatory (a `notNull` column, or a name/identifier) — a required checkbox means "must be checked". A field's error clears as soon as the user edits it.
13. **Discard confirmation**: set `design.popAction` (the close action) and `design.confirmOnDiscard = true`; when the user has edited any field, closing asks "Descartar alterações?" before running `popAction`. After a successful save call `this.markFormClean(state)` (if the modal stays open).

---

## 📎 Dropped Files: Attach vs. Read

Two different features accept a dragged file — pick by what the file is **for**:

| Goal | Use | Callback | Wiring |
| --- | --- | --- | --- |
| **Attach** the file (keep it as an `Attachment` linked to a record) | `design.allowDropAttachment = true` — the whole container becomes a drop target | `onFileUploaded(state, attachment, extras)` on the view (and `attachmentOnFilesUploaded` when an `AttachmentsEditSection` is embedded) | none beyond the flag |
| **Read** the file's content (import an OFX, CSV, XML, JSON…) | a `glyvio_core.FileDropAreaDesign` box in the body (drop **or** tap to pick), or `this.extensionsManager.file.readFiles({ extensions, as, extras })` from a button | `fileOnFilesLoaded(state, { files, rejected, extras })` — each file has `name`, `extension`, `size`, `content` (text, or base64 with `readAs: 'base64'`) | `this.extensionsManager.registerFile(this)` in the constructor + `implements glyvio_core.FileExtensionDelegate<S>` |

- `allowDropFile` is the **deprecated** old name of `allowDropAttachment` (same flag, same JSON). Write `allowDropAttachment` in new code; leave existing screens alone unless you are already editing them.
- The attach flag uploads the file to storage as a temporary attachment — it never gives you the content. Do not use it (and then download the attachment) to parse a file; use `FileDropAreaDesign`/`readFiles`.
- The flag is honored on modals, sidebars, tab sidebars, carts and rule sections. **Pages (`SimpleEditPage`) ignore it** in the app today — on a page, put a `FileDropAreaDesign` in the body instead.
- Text is decoded as UTF-8 with a windows-1252 fallback (Brazilian bank OFX files are often `CHARSET:1252`), so accents arrive intact. Files over `maxSizeBytes` (default 20 MB) or with another extension come back in `rejected`, not in `files`.

```typescript
// Reading an OFX dropped on the screen
constructor() {
  super();
  this.extensionsManager.registerFile(this);
}

// in getDesign
new glyvio_core.FileDropAreaDesign({
  key: 'ofx.drop',
  title: 'Arraste o arquivo OFX aqui',
  subtitle: 'ou clique para escolher',
  extensions: ['ofx'],
});

async fileOnFilesLoaded(state: S, loaded: glyvio_core.FilesLoaded): Promise<void> {
  const [file] = loaded.files;
  if (!file) return;
  // file.content is the OFX text
}
```

---

## 📋 Execution Steps

The agent must perform the following actions:

### Step 1: Create the Edit Modal File

Create a new file `src/views/modals/<entity_snake_case>_edit_modal.ts` inside the target plugin's codebase and write the implementation using the blueprint below.

### Step 2: Register the Route and Export the View

Add the route class to the routing configuration array (typically inside `src/index.ts` where other routes are loaded):

```typescript
glyvio_core.routerService.loadRoutes([
  // ... other routes
  YourEntityEditModalRoute,
]);
```

Then **export the view class** from `src/index.ts` (or from a barrel that `index.ts` re-exports). The app opens the view as `<namespace>.<getRouteNameObject()>`: a route that is registered but whose class is not exported compiles cleanly and still does not open (the console shows `A rota ... aponta para ..., mas o plugin não exporta essa classe`).

```typescript
export * from './views/modals/<entity_snake_case>_edit_modal';
```

### Step 3: (Optional) Attachments Section

Only when the user asks for file/attachment support on the entity. Deferred mode (`saveOnlyOnAction: true`) is required whenever the entity may not exist yet when the modal opens (create flow — client-generated id, not yet persisted) — which is the common case for an edit modal. All five pieces below are required together; do not stop after adding the section to `getDesign` — the upload callback and save-time flush are just as essential and easy to forget:

1. **State**: add `attachmentsTemp?: glyvio_core.AttachmentsEditSectionGetChanges;` to `<EntityName>EditModalState`.
2. **`initState`**: seed the pending-changes bucket, right after `await super.initState(state);`:
   ```typescript
   state.attachmentsTemp = { attachmentsTemp: [], attachmentsChanged: [] };
   ```
3. **Class declaration + constructor**: implement the delegate and register the extension:
   ```typescript
   export class <EntityName>EditModal
     extends glyvio_core.SimpleEditModal<<EntityName>EditModalState>
     implements glyvio_core.AttachmentExtensionDelegate<<EntityName>EditModalState>
   {
     constructor() {
       super(<EntityName>EditModalRoute);
       this.extensionsManager.registerAttachment(this);
     }
   ```
4. **Upload callback** (a method on the modal, not just inside the section):
   ```typescript
   async attachmentOnFilesUploaded(
     state: <EntityName>EditModalState,
     files: glyvio_entity.Attachment[],
     extras?: unknown,
   ): Promise<void> {
     await glyvio_core.AttachmentsEditSection.setTempAttachments(this, 'ATTACHMENT', state, files);
   }
   ```
5. **`getDesign`**: embed the section as the last entry in `design.sectionsDesign`:
   ```typescript
   glyvio_core.RuleSectionDesign.fromRoute(
     new glyvio_core.AttachmentsEditSectionRoute({
       entityName: glyvio_structure.AllEntities.<entityNameCamelCase>.getStructureName(),
       entityId: state.<entityNameCamelCase>?.id,
       saveOnlyOnAction: true,
       sectionIdentifier: 'ATTACHMENT',
       tempChanges: state.attachmentsTemp,
       // trackFieldOnEntity: glyvio_structure.AllEntities.<entityNameCamelCase>.mainAttachment.structureName, // only if the entity has a `mainAttachment` field
     }),
   ),
   ```
6. **Save control** (rule #7 above): in `actionSave`, after `entityService.saveList(...)` and before `popModal`:
   ```typescript
   const changes = await glyvio_core.AttachmentsEditSection.getChanges(this, 'ATTACHMENT', state);
   if (changes) {
     changes.entityId = state.<entityNameCamelCase>!.id;
     await glyvio_core.AttachmentsEditSection.saveEntities(changes);
   }
   ```

**Final check before considering the attachments section done**: re-read the modal file and confirm all of — state field, `initState` seed, `implements AttachmentExtensionDelegate`, `registerAttachment` in constructor, `attachmentOnFilesUploaded` method, section embed in `getDesign`, and `getChanges`/`saveEntities` in the save handler — are present. Missing any one is a silent bug (uploads don't attach, or attach but never persist), not a build error — `tsc`/`eslint`/`webpack build` all stay clean either way.

### Step 4: (Optional) Tabbed Sections

Only when the user asks for the form to be split into tabs (e.g. "General" / "Billing" / "Shipping") instead of one long scroll. Give every entry in `sectionsDesign` a `key`, then configure the modal design:

```typescript
getDesign(state: <EntityName>EditModalState, design: glyvio_core.SimpleEditModalDesign): void {
  // ...
  design.sectionsDesign = [
    new glyvio_core.FormSectionDesign({ key: 'summary', childDesign: /* ... */ }), // pinned, not a tab
    new glyvio_core.FormSectionDesign({ key: 'general', childDesign: /* ... */ }),
    new glyvio_core.FormSectionDesign({ key: 'billing', childDesign: /* ... */ }),
    new glyvio_core.FormSectionDesign({ key: 'shipping', childDesign: /* ... */ }),
  ];

  design.showSectionsInTabs = true;
  design.tabsDesign = [
    { title: 'General', sectionKeys: ['general'] },
    { title: 'Billing & Shipping', sectionKeys: ['billing', 'shipping'] },
  ];
  // Rendered above the tab strip on every tab instead of inside one:
  design.pinnedSectionKeysTop = ['summary'];
}
```

A section key left out of both `tabsDesign` and the pinned arrays (e.g. if `shipping` weren't listed above) still renders — it just gets its own separate tab, titled from its own `appBarDesign`.

---

## 📄 Code Blueprint (Template)

Replace all placeholder values wrapped in `<...>` with the corresponding input parameters:

```typescript
/**
 * State representation for the <EntityName> Edit Modal.
 */
export interface <EntityName>EditModalState extends glyvio_core.SimpleEditModalState<<EntityName>EditModalRouteParams> {
  /**
   * The <EntityName> record currently being created or edited.
   */
  <entityNameCamelCase>?: glyvio_entity.<EntityName> | null;
}

/**
 * Route parameters for navigating to the <EntityName> Edit Modal.
 */
export interface <EntityName>EditModalRouteParams extends glyvio_core.SimpleEditModalRouteParams {
  /**
   * The unique identifier of the <EntityName> record to edit. If omitted, a new record is created.
   */
  id?: string;
}

/**
 * Custom Edit Modal extending SimpleEditModal.
 * Used to create or update a <EntityName> record with form controls.
 */
export class <EntityName>EditModal extends glyvio_core.SimpleEditModal<<EntityName>EditModalState> {
  constructor() {
    super(<EntityName>EditModalRoute);
  }

  /**
   * Initializes the state of the modal. Loads the entity if ID is provided, otherwise creates a new record.
   */
  async initState(state: <EntityName>EditModalState): Promise<void> {
    await super.initState(state);

    if (state.routeParams?.id) {
      const qb = this.getMainQuery(state).addFilterOperator(
        glyvio_structure.AllEntities.<entityNameCamelCase>.id,
        state.routeParams.id,
      );
      const record = await qb.findFirst();
      if (!record) {
        throw new glyvio_core.GlyvioError({
          message: '<EntityName> not found.',
        });
      }
      state.<entityNameCamelCase> = record;
    } else {
      state.<entityNameCamelCase> = await glyvio_entity.<EntityName>.new();
    }
  }

  /**
   * Constructs the main QueryBuilder query used to retrieve the <EntityName> entity.
   */
  getMainQuery(state: <EntityName>EditModalState): glyvio_core.QueryBuilder<glyvio_entity.<EntityName>> {
    const qb = glyvio_core.QueryBuilder.fromEntity<glyvio_entity.<EntityName>>(glyvio_structure.AllEntities.<entityNameCamelCase>);
    this.runInterceptorsSync<<EntityName>EditModalInterceptor>((l) => l.populateMainQuery(state, qb));
    return qb;
  }

  /**
   * Processes events received from UI actions (like saving or canceling).
   */
  async events(state: <EntityName>EditModalState, action: glyvio_core.Action): Promise<glyvio_core.EventReturn> {
    if (action.key === 'save') {
      if (!(await this.validateForm(state))) {
        return 'STATE_UPDATE'; // the errors show under the fields
      }
      await this.actionSave(state);
      return 'STATE_FREEZED';
    }

    if (action.key === 'cancel') {
      await this.actionCancel(state);
      return 'STATE_FREEZED';
    }

    if (action.key == 'onChangeUserGroup') {
      state.<entityNameCamelCase>!.userGroupId = action.data.userGroupId;
      return 'STATE_UPDATE';
    }

    if (action.key == 'onChangeObservers') {
      state.<entityNameCamelCase>!.observers = action.data.observers;
      return 'STATE_UPDATE';
    }

    if (action.key == 'actionKeyChangeTags') {
      state.<entityNameCamelCase>!.tags = action.data.tags;
      return 'STATE_UPDATE';
    }

    return undefined;
  }

  /**
   * Closes the modal without saving changes.
   */
  async actionCancel(state: <EntityName>EditModalState): Promise<void> {
    await this.runInterceptorsAsync<<EntityName>EditModalInterceptor>(async (l) => {
      await l.onCancel(state);
    });
    await this.popModal(undefined);
  }

  /**
   * Saves the <EntityName> entity using entityService and triggers success toast.
   */
  async actionSave(state: <EntityName>EditModalState): Promise<void> {
    if (!state.<entityNameCamelCase>) {
      return;
    }

    // Assign default fallback values for booleans/fields here if not specified
    // e.g., state.<entityNameCamelCase>.active = state.<entityNameCamelCase>.active ?? true;

    if (!state.<entityNameCamelCase>.userGroupId) {
      throw new glyvio_core.GlyvioError({ message: 'A user group is required.' });
    }

    const queue: glyvio_entity.<EntityName>[] = [state.<entityNameCamelCase>];

    await this.runInterceptorsAsync<<EntityName>EditModalInterceptor>(async (l) => {
      await l.onSave(state, queue);
    });

    await glyvio_core.entityService.saveList(queue);

    await this.popModal(
      state.routeParams?.popActionKey
        ? new glyvio_core.Action({
            key: state.routeParams.popActionKey,
            data: state.<entityNameCamelCase>,
          })
        : undefined,
    );
    await this.showToastSuccess(state, '<EntityName> saved successfully');
  }

  /**
   * Mutates the SimpleEditModalDesign object to define the form and action layouts.
   */
  getDesign(state: <EntityName>EditModalState, design: glyvio_core.SimpleEditModalDesign): void {
    design.maxWidth = 800;
    design.appBarDesign = new glyvio_core.SimpleAppBarDesign({
      key: 'appBar',
      title: state.routeParams?.id ? 'Update <EntityName>' : 'Create <EntityName>',
    });

    design.sectionsDesign = [
      new glyvio_core.FormSectionDesign({
        key: 'main.section',
        childDesign: new glyvio_core.FormEntityLayoutDesign({
          columnSize: 280,
          key: 'main.layout',
          name: 'state.<entityNameCamelCase>',
          structureName: glyvio_structure.AllEntities.<entityNameCamelCase>.getStructureName(),
          actionKeyChangeUserGroup: 'onChangeUserGroup',
          actionKeyChangeObservers: 'onChangeObservers',
          actionKeyChangeTags: 'actionKeyChangeTags',
          // allowSelect?: boolean — when `false`, disables text selection/copy inside this
          // layout (and its descendant fields). Defaults to allowing selection; set it
          // explicitly to `false` only for read-only/display-style forms where copying the
          // rendered text is undesirable.
          children: [
            // Example of a required String field
            new glyvio_core.FormLayoutFieldDesign({
              columns: 1,
              key: '<fieldName1>.formField',
              child: new glyvio_core.StringTextfieldDesign({
                required: true,
                name: 'state.<entityNameCamelCase>.<fieldName1>',
                label: '<FieldLabel1>',
                autofocus: true,
              }),
            }),
            // Add more form fields (e.g. BooleanTextfieldDesign, DecimalTextfieldDesign) here
          ],
        }),
      }),
    ];

    design.actionBarDesign = [
      new glyvio_core.ActionButtonDesign({
        key: 'cancel.button',
        title: 'Cancel',
        type: 'SECONDARY',
        action: new glyvio_core.Action({
          key: 'cancel',
        }),
      }),
      new glyvio_core.ActionButtonDesign({
        key: 'save.button',
        title: 'Save',
        type: 'PRIMARY',
        action: new glyvio_core.Action({
          keyLoadingComponent: this.callBackId!,
          key: 'save',
        }),
      }),
    ];
  }
}

/**
 * Route definition for registering <EntityName>EditModal.
 */
export class <EntityName>EditModalRoute extends glyvio_core.SimpleEditModalRoute<<EntityName>EditModalRouteParams> {
  /**
   * Permissions checking for accessing the route.
   */
  getRoutePermission(): glyvio_permissions.Permission | undefined {
    return glyvio_permissions.<PermissionName>;
  }

  /**
   * The relative URL path for navigating to this edit modal.
   */
  getRoutePath(): string {
    return '<RoutePath>'; // e.g. '/custom-product-edit'
  }

  /**
   * Namespace identifying the custom plugin.
   */
  getRouteNameSpace(): string {
    return '<PluginNamespace>';
  }

  /**
   * Object/class name of the modal.
   */
  getRouteNameObject(): string {
    return '<EntityName>EditModal';
  }
}

/**
 * Interceptor class allowing other plugins to hook into <EntityName>EditModal.
 */
export abstract class <EntityName>EditModalInterceptor extends glyvio_core.SimpleEditModalInterceptor<<EntityName>EditModalState> {
  getListenerRoute(): new () => glyvio_core.CoreRoute<any> {
    return <EntityName>EditModalRoute;
  }

  /**
   * Hook to modify or add criteria to the main entity query.
   */
  populateMainQuery(
    state: <EntityName>EditModalState,
    queryBuilder: glyvio_core.QueryBuilder<glyvio_entity.<EntityName>>,
  ): void {}

  /**
   * Hook called when modal cancellation is triggered.
   */
  async onCancel(state: <EntityName>EditModalState): Promise<void> {}

  /**
   * Hook called prior to database save operations.
   */
  async onSave(state: <EntityName>EditModalState, queue: glyvio_entity.<EntityName>[]): Promise<void> {}
}
```
