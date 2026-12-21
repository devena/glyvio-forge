---
name: create-grid-page
description: "Generates a standard entity grid/gallery page with responsive grid cells, search, sidebar filtering, routing, and menu registration for a Glyvio plugin."
---
<!-- Generated from src/skills/create-grid-page/SKILL.md by tools/generate.py. Edit the source, not this file. -->
# Agent Skill: Create Custom Grid Page View in Glyvio

> **Padrão visual moderno:** monte o conteúdo com `glyvio_core.ui` e `SurfaceDesign`/`StackLayoutDesign`/`GridLayoutDesign`
> (guia `antigravity/rules/references/modern_layout.md`): cuidado com a ordem do `padding` (CSS nos modernos, LTRB nos antigos), spans
> responsivos no grid, cor por nome + `variant`, textos com chave ICU (`antigravity/rules/references/i18n.md`) e prints em 1440×900 e 390×844.

> **Filtros:** adicione só os campos em `design.filterSectionsDesign?.push(glyvio_core.FilterSidebar.section(...))`
> e descreva os filtros ativos em `getActiveFilterChips`/`clearFilter` — cabeçalho, busca, filtros salvos, rodapé e a
> linha de chips vêm da base (guia `antigravity/rules/references/filters_and_headers.md`).

This document defines a structured AI agent skill. Other AI coding agents or developers can load and execute this skill to generate a fully functional grid page view (extending `SimpleGridPage`) within a Glyvio plugin project.

---

## 🎯 Skill Metadata

```json
{
  "name": "create_grid_page",
  "description": "Generates a standard entity grid/gallery page with responsive grid cells, search, sidebar filtering, routing, and menu registration for a Glyvio plugin.",
  "Audience": "AI agents or developers with write access to a Glyvio plugin codebase.",
  "parameters": {
    "type": "object",
    "properties": {
      "entityName":      { "type": "string", "description": "Entity model name in glyvio_entity.* (e.g., Product, Customer)" },
      "pluginNamespace": { "type": "string", "description": "Plugin namespace string (e.g., my_plugin)" },
      "routePath":       { "type": "string", "description": "URL path starting with / (e.g., /products)" },
      "titleField":      { "type": "string", "description": "Primary field displayed on each grid card (e.g., name)" },
      "subtitleField":   { "type": "string", "description": "Secondary field displayed below the title (e.g., code)" },
      "imageField":      { "type": "string", "description": "Optional field for thumbnail/avatar image URL" },
      "sidebarFilters":  { "type": "array", "items": { "type": "string" }, "description": "Field names to expose as sidebar filter controls" },
      "menuGroup":       { "type": "string", "description": "Menu group key and display name where the page item will appear" }
    },
    "required": ["entityName", "pluginNamespace", "routePath", "titleField", "menuGroup"]
  }
}
```

---

## 📥 Required Input Parameters

To run this skill, the agent must obtain or ask for the following inputs:

1. **Entity Name** (e.g., `Product`, `Customer`): The name of the model in `glyvio_entity.*` to display in the grid.
2. **Plugin Namespace** (e.g., `my_plugin`): The namespace registered for the plugin.
3. **Route Path** (e.g., `/products-grid`): The URL path (must start with `/` and be a single word/slug).
4. **Display Fields**:
   - **Title field** (e.g., `name`): The field to display as the primary text of each card cell.
   - **Subtitle field** (e.g., `code`, `description`): The field to display as secondary text.
5. **Grid Size Config**:
   - **Cell Height** (e.g., `100`): Vertical height of each card in pixels.
   - **Cell Width** (e.g., `400`): Horizontal width of each card in pixels.
6. **Sidebar Filters** (e.g., `status`, `category`): Fields to build filter controls for.
7. **Main Search Fields** (e.g., `name`, `code`): Fields matched when typing in the top search bar.
8. **Menu Group** (a namespaced group of your plugin, e.g. `my_plugin.main`; settings screens go to the admin screen — see `register-menu-and-admin`): Where to place the menu item.

---

## 🚫 Environment Constraints & Rules

The executing agent MUST strictly adhere to these rules:

1. **No External Imports for Glyvio Globals**: Glyvio classes, decorators, services, and entities are injected globally at runtime. Do NOT import them from core packages.
   - _Example:_ Use `new glyvio_core.CardCellDesign(...)`, NOT `import { CardCellDesign } ...`
2. **Routing Rules**: `getRoutePath()` must return a path starting with `/` followed by lowercase letters, digits and hyphens, never underscores (no trailing slashes, no multiple segments unless URL-encoded).
3. **Data Types & Models**: All referenced model fields must exist under the namespace `glyvio_entity.<EntityName>`.
4. **No any or force cast**: Do not use `any` or force cast to `any` to resolve type errors. Find another way to solve the problem.
5. **`events()` — EventReturn rule**: Every new `action.key` handler added to `events()` **must** return `'STATE_UPDATE'` when it mutates state properties directly. Use `'STATE_FREEZED'` only for navigation actions (`pushPage`, `pushModal`, `popModal`). Never return `undefined` from a newly added key — that is a silent no-op.

---

## 📋 Execution Steps

The agent must perform the following actions:

### Step 1: Create the Grid Page View and Route File

Create a new file `src/views/pages/<entity_snake_case>_grid_page.ts` inside the target plugin's codebase and write the implementation using the blueprint below.

### Step 2: Register the Route and Export the View

Add the route class to the routing configuration array (typically inside `src/index.ts` where other routes are loaded):

```typescript
glyvio_core.routerService.loadRoutes([
  // ... other routes
  YourEntityGridPageRoute,
]);
```

Then **export the view class** from `src/index.ts` (or from a barrel that `index.ts` re-exports). The app opens the view as `<namespace>.<getRouteNameObject()>`: a route that is registered but whose class is not exported compiles cleanly and still does not open (the console shows `A rota ... aponta para ..., mas o plugin não exporta essa classe`).

```typescript
export * from './views/pages/<entity_snake_case>_grid_page';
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
      key: 'menu-item-your-entity-grid',
      title: 'Your Entity Grid',
      iconName: 'fa_grip', // FontAwesome icon
      colorTheme: 'BLUE', // Theme color
      route: new YourEntityGridPageRoute(),
    },
  ],
});
```

---

## 📄 Code Blueprint (Template)

Replace all placeholder values wrapped in `<...>` with the corresponding input parameters:

```typescript
// Define state filters for the sidebar
export interface <EntityName>GridPageRouteFilter extends glyvio_core.SimpleGridPageStateFilter {
  showDeleted?: boolean;
  <filterField1>?: string;
}

// Define route params
export interface <EntityName>GridPageRouteParams extends glyvio_core.SimpleGridPageRouteParams<<EntityName>GridPageRouteFilter> {}

// Define page state
export interface <EntityName>GridPageState
  extends glyvio_core.SimpleGridPageState<<EntityName>GridPageRouteParams, <EntityName>GridPageRouteFilter> {}

/**
 * Route definition for the <EntityName> Grid Page.
 */
export class <EntityName>GridPageRoute<Q extends <EntityName>GridPageRouteParams> extends glyvio_core.SimpleGridPageRoute<Q> {
  getRoutePath() {
    return '<RoutePath>'; // e.g. '/products-grid'
  }

  getRouteNameSpace() {
    return '<PluginNamespace>';
  }

  getRouteNameObject() {
    return '<EntityName>GridPage';
  }

  getRoutePermission(): glyvio_permissions.Permission | undefined {
    return glyvio_permissions.view_<entityNameSnakeCase>_grid_page;
  }
}

/**
 * Custom Grid Page component for displaying <EntityName> entities.
 */
export class <EntityName>GridPage extends glyvio_core.SimpleGridPage<<EntityName>GridPageState, glyvio_entity.<EntityName>> {
  constructor() {
    super(<EntityName>GridPageRoute);
    this.extensionsManager.registerReport(this);
  }

  async initState(state: <EntityName>GridPageState): Promise<void> {
    await super.initState(state);
    state.userConfigKey = '<EntityName><SnakeCase>_GRID_PAGE';
    await this.loadUserConfig(state);
  }

  /**
   * Configures visual components of the parent grid design view.
   */
  getDesign(state: <EntityName>GridPageState, design: glyvio_core.SimpleGridPageDesign): void {
    const appBar = design.appBarDesign as glyvio_core.SimpleAppBarDesign;
    appBar.key = 'appBar';
    appBar.title = '<EntityName> Grid';

    // Add Create New item button in AppBar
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

    // Grid item cell size overrides
    design.cellHeight = <CellHeight>; // e.g., 100
    design.cellWidth = <CellWidth>; // e.g., 400

    // Build sidebar filter components
    design.filterSectionsDesign?.push(
      new glyvio_core.FormSectionDesign({
        key: 'filters.section',
        childDesign: new glyvio_core.FormLayoutDesign({
          key: 'filter.layout',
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
   * Customizes card designs representing single entity grid items.
   *
   * IMPORTANT — choose one of the patterns below based on what the card looks like.
   * Full documentation with visual descriptions and code for each pattern is in
   * antigravity/rules/references/component_catalog_full.md §15.
   *
   * Pattern A — single row: title (expanded) + code/badge on the right.
   * Pattern B — two rows: title on top, subtitle below.
   * Pattern C — header row (title + status chip) + detail rows below.
   * Pattern D — avatar on the left + text column on the right.
   * Pattern E — title + multiple numeric KPIs (TwoLinesTotalizerBoxDesign) side by side.
   *
   * Quick-select rule:
   *   - Only 1 field to show               → Pattern A
   *   - Title + subtitle, no status        → Pattern B
   *   - Has a colored status chip          → Pattern C
   *   - Entity is a person/contact/user    → Pattern D
   *   - Has 2+ numeric values to highlight → Pattern E
   *   - Mix of the above                   → start from the closest pattern and combine.
   *
   * The root `child` of a CardCellDesign must ALWAYS be a layout (Row or Column),
   * never a bare text/chip widget.
   *
   * Replace the blueprint below with the chosen pattern from §15.
   * The snippet shown here is Pattern C as a starting point — swap freely.
   */
  getDesignForCell(state: <EntityName>GridPageState, item: glyvio_entity.<EntityName>): glyvio_core.CardCellDesign {
    return new glyvio_core.CardCellDesign({
      colorTheme: item.deleted ? 'RED' : undefined,
      padding: '12 16',
      child: new glyvio_core.ColumnLayoutDesign({
        children: [
          // Header row: title (expanded) + status chip
          new glyvio_core.ColumnLayoutFieldDesign({
            key: 'header.cell',
            child: new glyvio_core.RowLayoutDesign({
              crossAlignment: 'CENTER',
              children: [
                new glyvio_core.RowLayoutFieldDesign({
                  isExpanded: true,
                  key: 'name.cell',
                  child: new glyvio_core.StringTextDesign({
                    key: 'name.text',
                    value: item.<TitleField> ?? 'Unnamed Item',
                    style: 'TITLE_SMALL',
                  }),
                }),
                new glyvio_core.RowLayoutFieldDesign({
                  visible: item.deleted === true,
                  key: 'deleted.cell',
                  child: new glyvio_core.ChipDesign({
                    label: 'Deleted',
                    colorTheme: 'RED',
                  }),
                }),
              ],
            }),
          }),
          // Detail row — remove or duplicate for additional fields
          new glyvio_core.ColumnLayoutFieldDesign({
            key: 'subtitle.cell',
            child: new glyvio_core.StringTextDesign({
              key: 'subtitle.text',
              value: item.<SubtitleField> ?? '',   // e.g. item.code, item.category?.name
              style: 'BODY_SMALL',
              colorTheme: 'GREY',
            }),
          }),
        ],
      }),
    });
  }

  /**
   * Applies database query constraints when loading grid elements.
   */
  populateQueryBuilder(state: <EntityName>GridPageState, queryBuilder: glyvio_core.QueryBuilder<glyvio_entity.<EntityName>>): void {
    queryBuilder.setFromEntity(glyvio_structure.AllEntities.<entityNameCamelCase>);
    queryBuilder.addOrderByEntity(glyvio_structure.AllEntities.<entityNameCamelCase>.<TitleField>, 'ASC');

    if (!(state.filtersSidebar?.showDeleted ?? false)) {
      queryBuilder.addFilterOperator(glyvio_structure.AllEntities.<entityNameCamelCase>.deleted, false);
    }
  }

  /**
   * Maps general text-based search queries to database filters.
   */
  populateMainFilter(state: <EntityName>GridPageState, text: string): glyvio_core.QueryBuilderFilter {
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
   * Callback invoked when tapping/clicking a specific grid cell card.
   */
  async onCellTap(state: <EntityName>GridPageState, item: glyvio_entity.<EntityName>): Promise<void> {
    // Navigate to detail page/modal:
    // await this.pushPage(new YourEntityEditPageRoute({ id: item.id }));
  }

  /**
   * Event handlers for visual triggers (like create new item).
   */
  async events(state: <EntityName>GridPageState, action: glyvio_core.Action): Promise<glyvio_core.EventReturn> {
    if (action.key === 'new') {
      // await this.pushModal(new YourEntityEditModalRoute());
      return 'STATE_FREEZED';
    }

    // New state-mutating key → return 'STATE_UPDATE'
    // if (action.key === 'myKey') {
    //   state.myProperty = action.data;
    //   return 'STATE_UPDATE';
    // }

    return undefined;
  }

  /**
   * Database entity subscription listening.
   */
  getEntitiesListenning(state: <EntityName>GridPageState): glyvio_core.EntityListenning[] {
    return [
      new glyvio_core.EntityListenning({
        objectId: '*',
        structureName: glyvio_structure.AllEntities.<entityNameCamelCase>.getStructureName(),
      }),
    ];
  }

  /**
   * Entity tracking parameters definition.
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
