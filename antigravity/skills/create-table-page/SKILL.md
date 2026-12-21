---
name: create-table-page
description: "Generates a standard entity table page with spreadsheet-like columns, search, sidebar filtering, routing, and menu registration for a Glyvio plugin."
---
<!-- Generated from src/skills/create-table-page/SKILL.md by tools/generate.py. Edit the source, not this file. -->
# Agent Skill: Create Custom Table Page View in Glyvio

> **Padrão visual moderno:** monte o conteúdo com `glyvio_core.ui` e `SurfaceDesign`/`StackLayoutDesign`/`GridLayoutDesign`
> (guia `antigravity/rules/references/modern_layout.md`): cuidado com a ordem do `padding` (CSS nos modernos, LTRB nos antigos), spans
> responsivos no grid, cor por nome + `variant`, textos com chave ICU (`antigravity/rules/references/i18n.md`) e prints em 1440×900 e 390×844.

> **Filtros:** adicione só os campos em `design.filterSectionsDesign?.push(glyvio_core.FilterSidebar.section(...))`
> e descreva os filtros ativos em `getActiveFilterChips`/`clearFilter` — cabeçalho, busca, filtros salvos, rodapé e a
> linha de chips vêm da base (guia `antigravity/rules/references/filters_and_headers.md`).

This document defines a structured AI agent skill. Other AI coding agents or developers can load and execute this skill to generate a fully functional table page view (extending `SimpleTablePage`) within a Glyvio plugin project.

---

## 🎯 Skill Metadata

```json
{
  "name": "create_table_page",
  "description": "Generates a standard entity table page with spreadsheet-like columns, search, sidebar filtering, routing, and menu registration for a Glyvio plugin.",
  "Audience": "AI agents or developers with write access to a Glyvio plugin codebase.",
  "parameters": {
    "type": "object",
    "properties": {
      "entityName":       { "type": "string", "description": "Entity model name in glyvio_entity.* (e.g., Product, Customer)" },
      "pluginNamespace":  { "type": "string", "description": "Plugin namespace string (e.g., my_plugin)" },
      "routePath":        { "type": "string", "description": "URL path starting with / (e.g., /products)" },
      "columns":          { "type": "array", "items": { "type": "object", "properties": { "field": { "type": "string" }, "label": { "type": "string" } } }, "description": "Table columns — each entry is { field, label }" },
      "sidebarFilters":   { "type": "array", "items": { "type": "string" }, "description": "Field names to expose as sidebar filter controls" },
      "mainSearchFields": { "type": "array", "items": { "type": "string" }, "description": "Fields matched when typing in the top search bar" },
      "menuGroup":        { "type": "string", "description": "Menu group key and display name where the page item will appear" }
    },
    "required": ["entityName", "pluginNamespace", "routePath", "columns", "mainSearchFields", "menuGroup"]
  }
}
```

---

## 📥 Required Input Parameters

To run this skill, the agent must obtain or ask for the following inputs:

1. **Entity Name** (e.g., `Product`, `Customer`): The name of the model in `glyvio_entity.*` to display in the table.
2. **Plugin Namespace** (e.g., `my_plugin`): The namespace registered for the plugin.
3. **Route Path** (e.g., `/products-table`): The URL path (must start with `/` and be a single word/slug).
4. **Display Columns**:
   - For each column: **FieldName** (e.g., `code`, `name`), **Label** (e.g., `Code`, `Name`), **Width** (e.g., `100`, `150`, `'LARGE'`), and **Child Design Type** (e.g., `StringTextDesign`, `ChipDesign`).
5. **Sidebar Filters** (e.g., `category`, `status`): Fields to build filter controls for.
6. **Main Search Fields** (e.g., `name`, `code`): Fields matched when typing in the top search bar.
7. **Menu Group** (a namespaced group of your plugin, e.g. `my_plugin.main`; settings screens go to the admin screen — see `register-menu-and-admin`): Where to place the menu item.

---

## 🚫 Environment Constraints & Rules

The executing agent MUST strictly adhere to these rules:

1. **No External Imports for Glyvio Globals**: Glyvio classes, decorators, services, and entities are injected globally at runtime. Do NOT import them from core packages.
   - _Example:_ Use `new glyvio_core.TableLayoutRowDesign(...)`, NOT `import { TableLayoutRowDesign } ...`
2. **Routing Rules**: `getRoutePath()` must return a path starting with `/` followed by lowercase letters, digits and hyphens, never underscores (no trailing slashes, no multiple segments unless URL-encoded).
3. **Data Types & Models**: All referenced model fields must exist under the namespace `glyvio_entity.<EntityName>`.
4. **No any or force cast**: Do not use `any` or force cast to `any` to resolve type errors. Find another way to solve the problem.
5. **`events()` — EventReturn rule**: Every new `action.key` handler added to `events()` **must** return `'STATE_UPDATE'` when it mutates state properties directly. Use `'STATE_FREEZED'` only for navigation actions (`pushPage`, `pushModal`, `popModal`). Never return `undefined` from a newly added key — that is a silent no-op.
6. **Interpolation syntax — use the correct prefix for each type**:
   - `$S{...}` → String/text values.
   - `$D{...}` → **DateTime only**. NEVER use for Decimal or numeric fields.
   - `$N{...}` → Decimal/Number (counts, amounts, any `Decimal` type).
   - `$T{...}` → Translation/i18n key.
7. **Never vary the column set yourself — let the user do it**: `TableLayoutColumnDesign`/`TableLayoutCellDesign` have **no** `visible` property, and changing the *length* of `design.columns` (or of a row's `cells`) reactively from `state.filtersSidebar` breaks the table widget (header and rows must always have the same entries). For a user-toggleable "show/hide this column", use the built-in **"Personalizar colunas"** picker instead: declare every column (and its cell), mark optional ones `defaultHidden: true` and must-show ones `hideable: false` — the base removes hidden columns and their cells consistently. See `antigravity/rules/references/table_columns.md` §1.
8. **Sorting by column header is server-side**: mark columns `sortable: true` and map them in `applyColumnSort` (see the optional section below). Never sort rows on the client — the table is paginated.
---

## 📋 Execution Steps

The agent must perform the following actions:

### Step 1: Create the Table Page View and Route File

Create a new file `src/views/pages/<entity_snake_case>_table_page.ts` inside the target plugin's codebase and write the implementation using the blueprint below.

### Step 2: Register the Route and Export the View

Add the route class to the routing configuration array (typically inside `src/index.ts` where other routes are loaded):

```typescript
glyvio_core.routerService.loadRoutes([
  // ... other routes
  YourEntityTablePageRoute,
]);
```

Then **export the view class** from `src/index.ts` (or from a barrel that `index.ts` re-exports). The app opens the view as `<namespace>.<getRouteNameObject()>`: a route that is registered but whose class is not exported compiles cleanly and still does not open (the console shows `A rota ... aponta para ..., mas o plugin não exporta essa classe`).

```typescript
export * from './views/pages/<entity_snake_case>_table_page';
```

### Step 3: Register the Main Navigation Menu Item

Register the view in the main app menu sidebar:

```typescript
glyvio_core.menuRegistryService.addGroup({
  key: 'group_key',
  name: 'Group Name',
  position: 100, // Customize positioning
  items: [
    {
      key: 'menu-item-your-entity-table',
      title: 'Your Entity Table',
      iconName: 'fa_table', // FontAwesome icon
      colorTheme: 'BLUE', // Theme color
      route: new YourEntityTablePageRoute(),
    },
  ],
});
```

---

## 🧩 Optional: Full-Width Stretch & Row Grouping

Two `SimpleTablePageDesign` fields are easy to miss because they aren't part of the
base blueprint below — reach for them only when the request actually needs them.

- **`design.stretch?: boolean`** — when `true`, the table always fills 100% of the
  available width instead of allowing horizontal scroll; columns shrink/expand to
  fit. Set it once in `getDesign`: `design.stretch = true;`.

- **`design.groups?: TableLayoutGroupDesign[]` / `design.groupHeight?: number | string`**
  — renders a header row above each cluster of rows sharing the same
  `TableLayoutRowDesign.groupName`. Unlike the nestable `TableLayoutDesign` (which can
  derive `groups` automatically from `interopDesign.groupDesign`), `SimpleTablePage` has
  no such auto-derivation — you populate it yourself with three cooperating pieces:
  1. Add a third generic parameter (a `GS extends SimpleTablePageGroupState`) to the
     class, defining what one group aggregate looks like.
  2. Override `refreshGroupsState(state)` to compute the dataset-wide aggregates
     (independent of pagination — every row matching the current filters, not just the
     loaded page). Returning `[]` (the default) disables grouping entirely.
  3. Override `getDesignForGroup(state, groupState)` to turn each aggregate into a
     `TableLayoutGroupDesign`, and set `groupName` on matching rows in `getDesignForRow`.
  4. Put the ORDER BY that keeps each group's rows together (e.g. the status order) in
     `populateGroupOrderBy(state, qb)` — it runs before the user's column sorting.

  ```typescript
  export interface <EntityName>TableGroupState extends glyvio_core.SimpleTablePageGroupState {
    status?: glyvio_entity.<StatusEntity>;
  }

  export class <EntityName>TablePage extends glyvio_core.SimpleTablePage<
    <EntityName>TablePageState,
    glyvio_entity.<EntityName>,
    <EntityName>TableGroupState
  > {
    // ...

    getDesign(state: <EntityName>TablePageState, design: glyvio_core.SimpleTablePageDesign): void {
      // ...
      design.groupHeight = 36;
    }

    async refreshGroupsState(state: <EntityName>TablePageState): Promise<<EntityName>TableGroupState[]> {
      const groups = await glyvio_core.QueryBuilder.fromEntity<glyvio_entity.<StatusEntity>>(
        glyvio_structure.AllEntities.<statusEntityCamelCase>,
      ).findAll();
      return groups.map((s) => ({ key: s.id!, status: glyvio_entity.<StatusEntity>.fromJson(s)! }));
    }

    getDesignForGroup(
      state: <EntityName>TablePageState,
      groupState: <EntityName>TableGroupState,
    ): glyvio_core.TableLayoutGroupDesign {
      return new glyvio_core.TableLayoutGroupDesign({
        child: new glyvio_core.StringTextDesign({ value: '$S{stateGroup.status.name}' }),
      });
    }

    getDesignForRow(state: <EntityName>TablePageState, item: glyvio_entity.<EntityName>): glyvio_core.TableLayoutRowDesign {
      return new glyvio_core.TableLayoutRowDesign({
        groupName: item.<statusFieldCamelCase>Id ?? undefined, // must match a group's key (FK getters are string | null)
        cells: [/* ... */],
      });
    }
  }
  ```

  The returned `TableLayoutGroupDesign` (and its `child` tree) is interpolated against
  `{ stateGroup: groupState, state }`, so `$S{stateGroup.xxx}` reaches any field on your
  `GS` entry.

---

## 🧩 Optional: User column customization & header sorting

Built into the base — no host code, saved per user when `state.userConfigKey` is set
(the blueprint sets it). Details and compiled examples: `antigravity/rules/references/table_columns.md`.

- **"Personalizar colunas"** (app bar ⋮): the user hides/shows and reorders columns. Optional
  column fields: `label` (picker name), `hideable: false` (always shown), `defaultHidden: true`
  (optional column the user can add — still declare its cell in `getDesignForRow`).
- **Click-to-sort**: `sortable: true` on the column + override `applyColumnSort(state, qb, sort)`
  returning `true` when it added the ORDER BY (`sort.column` is the `columnName`,
  `sort.direction` `'ASC' | 'DESC'`). Your own ORDER BY in `populateQueryBuilder` becomes the tie-break.
- **Grouped or tree pages**: put the group ORDER BY in `populateGroupOrderBy(state, qb)`, not in
  `populateQueryBuilder`; without that override, column sorting is turned off on grouped/tree pages.

---

## 📄 Code Blueprint (Template)

Replace all placeholder values wrapped in `<...>` with the corresponding input parameters:

```typescript
// Define state filters for the sidebar
export interface <EntityName>TableFilter extends glyvio_core.SimpleTablePageStateFilter {
  // Add sidebar filters here (e.g., category?: string;)
  <filterField1>?: string;
  showDeleted?: boolean;
}

// Define route params
export interface <EntityName>TableRouteParams extends glyvio_core.SimpleTablePageRouteParams<<EntityName>TableFilter> {}

// Define page state
export interface <EntityName>TablePageState
  extends glyvio_core.SimpleTablePageState<<EntityName>TableRouteParams, <EntityName>TableFilter> {}

/**
 * Route definition for the <EntityName> Table Page.
 */
export class <EntityName>TablePageRoute extends glyvio_core.SimpleTablePageRoute<<EntityName>TableRouteParams> {
  getRoutePath() {
    return '<RoutePath>'; // e.g., '/products-table'
  }

  getRouteNameSpace() {
    return '<PluginNamespace>';
  }

  getRouteNameObject() {
    return '<EntityName>TablePage';
  }

  getRoutePermission(): glyvio_permissions.Permission | undefined {
    return glyvio_permissions.view_<entityNameSnakeCase>_table_page;
  }
}

/**
 * Custom Table Page component for displaying <EntityName> entities.
 */
export class <EntityName>TablePage extends glyvio_core.SimpleTablePage<<EntityName>TablePageState, glyvio_entity.<EntityName>> {
  constructor() {
    super(<EntityName>TablePageRoute);
    this.extensionsManager.registerReport(this);
  }

  async initState(state: <EntityName>TablePageState): Promise<void> {
    await super.initState(state);
    state.userConfigKey = '<EntityName><SnakeCase>_TABLE_PAGE';
    await this.loadUserConfig(state);
  }

  /**
   * Configures the columns, search layout, and sidebar filters.
   */
  getDesign(state: <EntityName>TablePageState, design: glyvio_core.SimpleTablePageDesign): void {
    const appBar = design.appBarDesign as glyvio_core.SimpleAppBarDesign;
    appBar.key = 'appBar';
    appBar.title = '<EntityName> Table';

    // Add Create New item button
    appBar.putButtonOn(
      new glyvio_core.ActionButtonDesign({
        key: 'new.button',
        type: 'SECONDARY',
        iconName: 'sax_linear_add',
        action: new glyvio_core.Action({
          key: 'new',
          data: {},
        }),
      }),
      0,
    );
    appBar.putButtonOn(this.extensionsManager.report!.getButton());

    // Define table columns
    design.columns = [
      new glyvio_core.TableLayoutColumnDesign({
        columnName: '<fieldName1>',
        width: 150,
        key: '<fieldName1>.column',
        child: new glyvio_core.StringTextDesign({ key: '<fieldName1>.text', value: '<ColumnLabel1>' }),
      }),
      // Add more columns as needed
      new glyvio_core.TableLayoutColumnDesign({
        width: 80,
        columnName: 'options',
        key: 'options.column',
        child: new glyvio_core.StringTextDesign({ value: '' }),
      }),
    ];

    // Build sidebar filter components
    design.filterSectionsDesign?.push(
      new glyvio_core.FormSectionDesign({
        key: 'filters.section',
        childDesign: new glyvio_core.FormLayoutDesign({
          key: 'filters.layout',
          columnSize: 280,
          children: [
            new glyvio_core.FormLayoutFieldDesign({
              key: 'showDeleted.formField',
              child: new glyvio_core.BooleanTextfieldDesign({
                key: 'showDeleted.textfield',
                name: 'state.filtersSidebar.showDeleted',
                label: 'Show Deleted',
              }),
            }),
          ],
        }),
      }),
    );
  }

  /**
   * Formats how each database record is mapped to the table row cells.
   */
  public getDesignForRow(state: <EntityName>TablePageState, item: glyvio_entity.<EntityName>): glyvio_core.TableLayoutRowDesign {
    return new glyvio_core.TableLayoutRowDesign({
      cells: [
        new glyvio_core.TableLayoutCellDesign({
          columnName: '<fieldName1>',
          key: '<fieldName1>.cell',
          child: new glyvio_core.StringTextDesign({
            key: '<fieldName1>.text',
            value: '$S{item.<fieldName1>}',
          }),
        }),
        // Option cell
        new glyvio_core.TableLayoutCellDesign({
          columnName: 'options',
          key: 'options.cell',
          child: new glyvio_core.OptionsButtonDesign({
            key: 'options.button',
            keyLoadingListener: `options_$S{item.id}`,
            actions: [
              new glyvio_core.OptionActionDesign({
                key: 'delete.option',
                title: 'Delete',
                visible: '{{#if item.deleted}}false{{else}}true{{/if}}',
                action: new glyvio_core.Action({
                  key: 'confirmDelete',
                  keyLoadingComponent: `options_$S{item.id}`,
                  data: { id: '$S{item.id}' },
                }),
              }),
            ],
          }),
        }),
      ],
    });
  }

  /**
   * Builds the database select query and applies filters.
   */
  populateQueryBuilder(
    state: <EntityName>TablePageState,
    queryBuilder: glyvio_core.QueryBuilder<glyvio_entity.<EntityName>>,
  ): void {
    queryBuilder.setFromEntity(glyvio_structure.AllEntities.<entityNameCamelCase>);
    queryBuilder.addOrderByEntity(glyvio_structure.AllEntities.<entityNameCamelCase>.<TitleField>, 'ASC');

    if (!(state.filtersSidebar?.showDeleted ?? false)) {
      queryBuilder.addFilterOperator(glyvio_structure.AllEntities.<entityNameCamelCase>.deleted, false);
    }
  }

  /**
   * Formats query filter matching the main top search bar input.
   */
  populateMainFilter(state: <EntityName>TablePageState, text: string): glyvio_core.QueryBuilderFilter {
     return new glyvio_core.QueryBuilderFilter({
      ors: [
        new glyvio_core.QueryBuilderFilterILike({
          field: glyvio_structure.AllEntities.<entityNameCamelCase>.<TitleField>,
          value: text,
        }),
      ],
     });
  }

  /**
   * Processes events received from UI actions (like delete confirmation).
   */
  async events(state: <EntityName>TablePageState, action: glyvio_core.Action): Promise<glyvio_core.EventReturn> {
    if (action.key === 'new') {
      await this.onTapNew(state);
      return 'STATE_FREEZED';
    }

    if (action.key === 'confirmDelete') {
      await this.showConfirmationError(
        state,
        'Delete <EntityName>',
        'Are you sure you want to delete this item?',
        'delete',
        action.data,
      );
      return 'STATE_FREEZED';
    }

    if (action.key === 'delete') {
      await this.onDelete(state, action.data.id);
      return 'STATE_FREEZED';
    }

    // New state-mutating key → return 'STATE_UPDATE'
    // if (action.key === 'myKey') {
    //   state.myProperty = action.data;
    //   return 'STATE_UPDATE';
    // }

    return undefined;
  }

  async onTapNew(state: <EntityName>TablePageState): Promise<void> {
    // Navigation to create new record
  }

  async onDelete(state: <EntityName>TablePageState, id: string): Promise<void> {
    await glyvio_core.entityService.saveInput({ deleted: true }, glyvio_structure.AllEntities.<entityNameCamelCase>.getStructureName(), id);
    await this.showToastSuccess(state, '<EntityName> deleted successfully.');
  }

  /**
   * Defines navigation action when a row is clicked/tapped.
   */
  async onRowTap(state: <EntityName>TablePageState, item: glyvio_entity.<EntityName>): Promise<void> {
    // Implement navigation or callback here
  }

  /**
   * Hooks into activity/telemetry tracking.
   */
  getEntitiesListenning(_state: <EntityName>TablePageState): glyvio_core.EntityListenning[] {
    return [
      new glyvio_core.EntityListenning({
        objectId: '*',
        structureName: glyvio_structure.AllEntities.<entityNameCamelCase>.getStructureName(),
      }),
    ];
  }

  /**
   * Hooks into activity/telemetry tracking.
   */
  getEntityToTracking(item: glyvio_entity.<EntityName>): { structureName: string; objectId: string } | undefined {
    return {
      structureName: glyvio_structure.AllEntities.<entityNameCamelCase>.getStructureName(),
      objectId: item.id!,
    };
  }
}
```

> **Sobre o botão de report acima** — `registerReport(this)` + `getButton()` expõem o seletor
> **nativo de Report Records** (`glyvio_entity.Report`, o modelo configurado pelo app), não um
> controller que você tenha escrito. O seletor só lista registros cujo `screenPaths` contenha
> `{ path: '<o path desta rota>', type: '<o tipo desta rota>' }` — ou seja, **vincular um relatório
> a esta tela é cadastro, não código**. A tela não precisa implementar nada: `openExternalUrl` já
> vem de `CoreView`.
>
> Para abrir uma **Custom Page** (HTML/Plotly gerada pelo `glyvio-custom-page-agent`), não use
> este botão — adicione um `ActionButtonDesign` comum e, na action, chame
> `await this.openCustomPage(name, isPublic?, parameters?)`, retornando `'STATE_FREEZED'`.
> **Não monte a URL à mão**: o cliente Flutter resolve BASE_URL, company id e token sozinho, e
> converte `parameters` em query string. Do lado do controller eles chegam em
> `WebRequest.requestParams` sempre como **string** e são **entrada não confiável** — valide e
> reautorize no servidor. Ver a skill `create-custom-page`.
