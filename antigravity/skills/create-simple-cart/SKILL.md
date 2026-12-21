---
name: create-simple-cart
description: "Generates a standard cart drawer view for managing temporary item selections (such as shopping carts, booking lists, or item checkout bins), configuring item statuses, handles file attachments, and handles adding/removing actions."
---
<!-- Generated from src/skills/create-simple-cart/SKILL.md by tools/generate.py. Edit the source, not this file. -->
# Agent Skill: Create Custom SimpleCart View in Glyvio

> **Jeannie on this screen:** the core already gives her the title, record, filters and rows. To let her act here (set the client, save; `add_item`/`remove_item` come ready), use the skill `expose-screen-to-jeannie`; actions that save, send or delete must ask for confirmation.

> **Padrão visual moderno:** monte o conteúdo com `glyvio_core.ui` e `SurfaceDesign`/`StackLayoutDesign`/`GridLayoutDesign`
> (guia `antigravity/rules/references/modern_layout.md`): cuidado com a ordem do `padding` (CSS nos modernos, LTRB nos antigos), spans
> responsivos no grid, cor por nome + `variant`, textos com chave ICU (`antigravity/rules/references/i18n.md`) e prints em 1440×900 e 390×844.

This document defines a structured AI agent skill. Other AI coding agents or developers can load and execute this skill to generate a fully functional cart drawer panel (extending `SimpleCart`) within a Glyvio plugin project.

---

## 🎯 Skill Metadata

- **Name**: `create_simple_cart`
- **Description**: Generates a standard cart drawer view for managing temporary item selections (such as shopping carts, booking lists, or item checkout bins), configuring item statuses, handles file attachments, and handles adding/removing actions.
- **Audience**: AI agents or developers with write access to a Glyvio plugin codebase.

---

## 📥 Required Input Parameters

To run this skill, the agent must obtain or ask for the following inputs:

1. **Cart Name** (e.g., `Shopping`, `ResourceSelection`): The name of the cart class and logical context.
2. **Plugin Namespace** (e.g., `my_plugin`): The namespace registered for the plugin.
3. **Route Path** (e.g., `/shopping-cart`): The URL path (must start with `/` and be a single word/slug).
4. **Target Entity Names**: The model entity names (under `glyvio_entity.*`) whose items can be added/removed.
5. **Add/Remove Logic**: Database modifications or state updates executed when adding or removing item entries.

---

## 🚫 Environment Constraints & Rules

The executing agent MUST strictly adhere to these rules:

1. **No External Imports for Glyvio Globals**: Glyvio classes, decorators, services, and entities are injected globally at runtime. Do NOT import them from core packages.
   - _Example:_ Use `new glyvio_core.SimpleCartDesign(...)`, NOT `import { SimpleCartDesign } ...`
2. **Strict Routing rules**: `getRoutePath()` must return a path starting with `/` followed by lowercase letters, digits and hyphens, never underscores.
3. **No any or force cast**: Do not use `any` or force cast to `any` to resolve type errors. Find another way to solve the problem.
4. **`events()` — EventReturn rule**: Every new `action.key` handler added to `events()` **must** return `'STATE_UPDATE'` when it mutates state properties directly. Use `'STATE_FREEZED'` only for navigation actions (`pushPage`, `pushModal`, `popModal`). Never return `undefined` from a newly added key — that is a silent no-op.
5. **Attachments section — all 4 pieces are required together, never just some (NON-NEGOTIABLE)**: If the cart embeds an `AttachmentsEditSectionRoute` (via `glyvio_core.RuleSectionDesign.fromRoute(...)`) in deferred mode (`saveOnlyOnAction: true`), the host cart itself — not just the section — must ALSO wire the file-picker callback and the save-time flush. Forgetting any one of these four leaves uploads silently broken or never persisted:
   1. `implements glyvio_core.AttachmentExtensionDelegate<<CartName>CartState>` on the class declaration.
   2. `this.extensionsManager.registerAttachment(this);` in the constructor.
   3. `async attachmentOnFilesUploaded(state, files, extras) { await glyvio_core.AttachmentsEditSection.setTempAttachments(this, '<sectionIdentifier>', state, files); }` — forwards uploads picked via the section's own "+" button into its temp state. The `'<sectionIdentifier>'` string must match the `sectionIdentifier` used when embedding the section in `getDesign`.
   4. In **every** save handler that persists the host entity (a cart may have more than one, e.g. `onSave` that stays open vs `onSaveAndLeave` that closes) — after `entityService.saveList(...)`, flush the section's pending changes:
      ```typescript
      const changes = await glyvio_core.AttachmentsEditSection.getChanges(this, '<sectionIdentifier>', state);
      if (changes) {
        changes.entityId = state.<entityNameCamelCase>!.id;
        await glyvio_core.AttachmentsEditSection.saveEntities(changes);
      }
      ```
       This must run in **every** code path that calls `entityService.saveList`/`saveEntity` for the host entity — not just one of several save actions.

6. **`userGroupId` on every new entity save (NON-NEGOTIABLE)**: In every custom cart handler that creates an entity, set an explicit, authorized `userGroupId` before calling a save API or adding it to a queue. Child/join records inherit their owning entity's group. Do not use an arbitrary client value, silently default a human action to `'core_admin'`, or replace the group during a normal update.
   - See the full "Attachments Section (optional)" recipe below for the matching `initState` seed and `getDesign` embedding — all four pieces plus the seed/embed must be present together for attachments to work end-to-end.
5. **Tabbed sections (`showSectionsInTabs`) — optional, use only for multi-section carts**: `SimpleCartDesign.showSectionsInTabs?: boolean | string` switches `sectionsDesign` from one continuous scroll into a tabbed layout. Every section in `sectionsDesign` needs a `key`. By default each section becomes its own tab, titled from that section's own `appBarDesign`. Use `design.tabsDesign?: SimpleCartTabGroupDesign[]` (`{ title: string; sectionKeys: string[] }`) to group multiple section keys under one custom-titled tab instead. Use `design.pinnedSectionKeysTop?: string[]` / `design.pinnedSectionKeysBottom?: string[]` to keep specific section keys (e.g. cart totals/actions) rendered above/below the tabs on every tab, instead of living inside one — a key can be pinned Top or Bottom, never both, and a pinned key must not also appear in `tabsDesign`. Only turn this on when the cart genuinely has multiple distinct sections worth separating — a single-section cart should leave `showSectionsInTabs` unset.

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

### Step 1: Create the SimpleCart File

Create a new file `src/views/carts/<cart_name_snake_case>_cart.ts` inside the target plugin's codebase and write the implementation using the blueprint below.

### Step 2: Register the Route and Export the View

Add the route class to the routing configuration array (typically inside `src/index.ts` where other routes are loaded):

```typescript
glyvio_core.routerService.loadRoutes([
  // ... other routes
  YourCartRoute,
]);
```

Then **export the view class** from `src/index.ts` (or from a barrel that `index.ts` re-exports). The app opens the view as `<namespace>.<getRouteNameObject()>`: a route that is registered but whose class is not exported compiles cleanly and still does not open (the console shows `A rota ... aponta para ..., mas o plugin não exporta essa classe`).

```typescript
export * from './views/carts/<cart_name_snake_case>_cart';
```

### Step 3: (Optional) Attachments Section

Only when the user asks for file/attachment support on the cart's host entity. Deferred mode (`saveOnlyOnAction: true`) is required whenever the entity may not exist yet when the cart opens (new record — client-generated id, not yet persisted) — which is the common case for a create/edit cart. All five pieces below are required together; do not stop after adding the section to `getDesign` — the upload callback and save-time flush are just as essential and easy to forget:

1. **State**: add `attachmentsTemp?: glyvio_core.AttachmentsEditSectionGetChanges;` to `<CartName>CartState`.
2. **`initState`**: seed the pending-changes bucket, right after `await super.initState(state);`:
   ```typescript
   state.attachmentsTemp = { attachmentsTemp: [], attachmentsChanged: [] };
   ```
3. **Class declaration + constructor**: implement the delegate and register the extension:
   ```typescript
   export class <CartName>Cart
     extends glyvio_core.SimpleCart<<CartName>CartState>
     implements glyvio_core.AttachmentExtensionDelegate<<CartName>CartState>
   {
     constructor() {
       super(<CartName>CartRoute);
       this.extensionsManager.registerAttachment(this);
     }
   ```
4. **Upload callback** (a method on the cart, not just inside the section):
   ```typescript
   async attachmentOnFilesUploaded(
     state: <CartName>CartState,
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
6. **Save control** (rule #5 above): in **every** save handler, after `entityService.saveList(...)`:
   ```typescript
   const changes = await glyvio_core.AttachmentsEditSection.getChanges(this, 'ATTACHMENT', state);
   if (changes) {
     changes.entityId = state.<entityNameCamelCase>!.id;
     await glyvio_core.AttachmentsEditSection.saveEntities(changes);
   }
   ```

**Final check before considering the attachments section done**: re-read the cart file and confirm all of — state field, `initState` seed, `implements AttachmentExtensionDelegate`, `registerAttachment` in constructor, `attachmentOnFilesUploaded` method, section embed in `getDesign`, and `getChanges`/`saveEntities` in **every** save path — are present. Missing any one is a silent bug (uploads don't attach, or attach but never persist), not a build error — `tsc`/`eslint`/`webpack build` all stay clean either way.

---

## 📄 Code Blueprint (Template)

Replace all placeholder values wrapped in `<...>` with the corresponding input parameters:

```typescript
// Define route params
export interface <CartName>CartRouteParams extends glyvio_core.SimpleCartRouteParams {}

// Define page state
export interface <CartName>CartState extends glyvio_core.SimpleCartState<<CartName>CartRouteParams> {
  // Add state properties here
}

/**
 * Route definition for invoking the <CartName> Cart.
 */
export class <CartName>CartRoute extends glyvio_core.SimpleCartRoute<<CartName>CartRouteParams> {
  getRoutePath(): string {
    return '<RoutePath>'; // e.g. '/shopping-cart'
  }

  getRouteNameSpace(): string {
    return '<PluginNamespace>';
  }

  getRouteNameObject(): string {
    return '<CartName>Cart';
  }

  getRoutePermission(): glyvio_permissions.Permission | undefined {
    return glyvio_permissions.view_<cartNameSnakeCase>_cart;
  }
}

/**
 * Custom Cart view class.
 */
export class <CartName>Cart extends glyvio_core.SimpleCart<<CartName>CartState> {
  constructor() {
    super(<CartName>CartRoute);
  }

  async initState(state: <CartName>CartState): Promise<void> {
    await super.initState(state);
  }

  /**
   * Configures design details like titles, icons, and action buttons.
   */
  getDesign(state: <CartName>CartState, design: glyvio_core.SimpleCartDesign): void {
    // ⚠️ titleOpened/subtitleOpened are plain `string` in @types — never a design object.
    design.titleOpened = '<CartName> Cart';
    // 💡 Optional: discreet subtitle rendered below titleOpened in the cart's fixed top header.
    // design.subtitleOpened = 'Manage your selected items';
    design.icon = 'fa_shoppingCart';
    design.sectionsDesign = [
      // Sections for rendering cart items
    ];
  }

  /**
   * Resolves the current status of an item relative to the cart.
   * Return 'ADDED', 'ALLOW_ADD', 'NOT_ALLOWED', or 'PROCESSING'.
   */
  getStatusItemOfCart(state: <CartName>CartState, entityName: string, entityId: string, data: unknown): glyvio_core.CartItemStatus {
    // 💡 Example: Determine if item is already inside state selection list
    return 'ALLOW_ADD';
  }

  /**
   * Processes adding an item into the cart.
   */
  async addItemToCart(state: <CartName>CartState, entityName: string, entityId: string, data: unknown): Promise<unknown | undefined> {
    // 💡 Example: Append item to database or cart state
    return data;
  }

  /**
   * Processes removing an item from the cart.
   */
  async removeItemFromCart(state: <CartName>CartState, entityName: string, entityId: string, data: unknown): Promise<unknown | undefined> {
    // 💡 Example: Remove item from database or cart state
    return data;
  }

  /**
   * Event handlers for custom interactions.
   */
  async events(state: <CartName>CartState, action: glyvio_core.Action): Promise<glyvio_core.EventReturn> {
    // New state-mutating key → return 'STATE_UPDATE'
    // if (action.key === 'myKey') {
    //   state.myProperty = action.data;
    //   return 'STATE_UPDATE';
    // }
    return undefined;
  }
}

/**
 * Custom Interceptor class for SimpleCart.
 */
export abstract class <CartName>CartListener extends glyvio_core.SimpleCartListener<<CartName>CartState> {
  getListenerRoute(): new () => glyvio_core.CoreRoute<any> {
    return <CartName>CartRoute;
  }
}
```
