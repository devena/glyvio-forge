---
name: create-mcp-tool
description: "Generates a tool for the Glyvio MCP server (the endpoint AI assistants such as Claude or ChatGPT connect to with an API key or OAuth): a class extending SimpleMcpTool, registered with the @McpTool decorator in the server layer (plugin/server), with a model-friendly name, description and argument schema, read-only or write access, validation, short error codes and an optional live check through tools/list and tools/call. Requires core 0.13.38+."
---
<!-- Generated from src/skills/create-mcp-tool/SKILL.md by tools/generate.py. Edit the source, not this file. -->
# Agent Skill: Create MCP Tool in Glyvio

Generates and registers a tool that the **Glyvio MCP server** offers to external AI assistants. A user connects an
assistant to a company (Profile › Connect AI, or an API key) and the assistant sees the server's native tools
(`query`, `get_record`, `describe_entities`…) plus every tool that the active plugins declare with
`@glyvio_core.McpTool`. The tool runs in the **server layer**, as the user who owns the API key.

Requires **core 0.13.38 or newer**: check that `plugin/server/@types/glyvio_core.d.ts` declares `McpTool` and
`SimpleMcpTool`. If it does not, regenerate the types (`run_helper.sh`); if they are still missing, stop and tell the
operator that the target core does not have MCP tools.

---

## 🧭 Which "tool" skill to use

| The tool is called by… | Use |
|---|---|
| An external AI assistant connected to the company's MCP server | **this skill** (`@McpTool`, server layer) |
| The Jeannie agent, running something in the customer's environment (local network, files, secrets) | `create-system-tool` (`@SystemTool`, environment layer) |
| A custom agent of the plugin with its own prompt and tools | `create-custom-agent` |

The three registries are separate: an `@McpTool` never shows up for the Jeannie, and a `@SystemTool` never shows up in
the MCP server. If the operator just says "create a tool for the AI", ask which of the three callers they mean.

Do not create an MCP tool for something the native tools already do well: listing or reading records of one entity is
`query`/`get_record`. A plugin tool is worth it when it **encodes a business rule** (a metric, a multi-table lookup
with the right filters) or **performs a write** the way the app does it.

---

## 📥 Required Input Parameters

1. **Tool name**: `^[a-zA-Z0-9_-]{1,64}$`, snake_case, **prefixed with the plugin namespace** (`crm_clients_without_purchase`).
2. **What it does**, in one or two sentences — this becomes the description the model reads.
3. **Arguments**: name, type, required or optional, meaning of each.
4. **Read or write**: does it only query, or does it change data?
5. **Business logic**: the queries and saves.
6. **Permissions**: which permission (if any) the user needs beyond what the queries already enforce.

Ask for whatever is missing; do not guess business rules.

---

## 🚫 Rules

1. **Glyvio globals are not imported.** `glyvio_core`, `glyvio_entity`, `glyvio_structure`, `glyvio_permissions` are
   injected at runtime.
2. **`handle` is synchronous**, like `SimpleController.handle`. No `async`, no promises.
3. **The name is a contract.** An invalid name, or a name already registered by another plugin, is **ignored
   silently** (only a server log line), and a native tool with the same name always wins. Always use the plugin
   prefix, and never rename a published tool without telling the operator: assistants already configured stop
   finding it.
4. **Validate inside `handle`.** The server checks the arguments only against `type`, `properties`, `required`,
   `items` and `additionalProperties`. `enum`, `format`, `pattern`, `minimum`, `maxLength` are documentation for the
   model: they are **not** enforced. Trim strings, clamp limits, check formats yourself.
5. **Errors are short codes.** Throw `glyvio_core.GlyvioValidationError` with a `message` matching
   `[A-Za-z0-9_.$-]{1,80}` (e.g. `crm_visit_client_not_found`) and put details in `arguments`. A free-text message is
   replaced by a generic "unexpected error" before reaching the assistant. Use `arguments` to help the model recover
   (e.g. the list of valid options).
6. **Read-only tools declare `allowInReadonly: true`.** They are the only ones a read-only API key can see, and they
   run in a read-only transaction: any write inside them fails. A tool that writes leaves the default (`false`) and
   says "Needs an API key with write access." at the end of its description.
7. **The tool runs as the API key's user.** `queryService.find` already applies that user's permissions to the rows.
   Anything else is yours to check: an operation-specific permission (`permissionService.hasPermissionInGroup`), and
   — before a write that does not go through a permission check — that the target record is visible to the user (a
   `queryService.find` by id that returns nothing means "not found").
8. **Always bound the result.** Add `limit` to every list (default around 20, hard cap around 100) and select only the
   columns the model needs. A result over the server's size limit (1 MB by default) is rejected, and a call that runs
   too long (60 s by default) is cancelled.
9. **Never interpolate arguments into SQL.** Use `?` with typed params. A table or column name that comes from an
   argument must be validated against `glyvio_structure.AllEntities` first.
10. **A `YYYY-MM-DD` argument is a calendar day; convert it according to the field it goes to.** Both forms return
    `undefined` for a day that does not exist.
    - **Date-time field** (an all-day event, a start/end): `glyvio_core.DateTime.fromCalendarDay(day)` — 00:00 in the
      **company's time zone**. Midnight UTC here lands on the previous evening for companies west of Greenwich.
    - **Date-only field**: `glyvio_core.DateTime.fromCalendarDay(day, false)` — midnight UTC, the convention for
      date-only fields.
11. **No try/catch** around the business logic unless the operator asks.

---

## ✍️ Writing for the model

The description and the schema are the only documentation the assistant has.

- **Description**: what the tool returns or changes, when to use it, defaults, and how it relates to other tools
  ("find ids with `core_user_search`"). English, one paragraph.
- **Every property has a `description`**, with format and example (`"YYYY-MM-DD"`, `"client id"`).
- Prefer few, forgiving arguments: accept an id **or** an exact name when the model is unlikely to know the id, and
  when the value does not match, fail with a code and the valid options in `arguments`.
- Return a small object with named keys (`{ clients: [...] }`, `{ id, name, status }`), not a bare array. A string
  return is sent as is; anything else is sent as JSON.

---

## 🛠️ Execution Steps

### Step 1: Create the tool file

`plugin/server/src/mcp_tools/<tool_name>_mcp_tool.ts` — one file per tool, or one file per subject with a few
related tools. Do not put it in `controllers/`, `interceptors/` or `strategies/`.

**Read tool:**

```typescript
interface ClientsWithoutPurchaseArgs {
  days: number;
  limit?: number;
}

@glyvio_core.McpTool({
  name: 'crm_clients_without_purchase',
  description:
    'Lists clients the user can see that have no sale in the last N days, oldest last sale first. Use it to find clients to reactivate.',
  inputSchema: {
    type: 'object',
    properties: {
      days: { type: 'integer', description: 'Days without a sale, 1 to 3650 (e.g. 90).' },
      limit: { type: 'integer', description: 'Maximum rows, 1 to 100. Default 20.' },
    },
    required: ['days'],
  },
  allowInReadonly: true,
})
export class CrmClientsWithoutPurchaseMcpTool extends glyvio_core.SimpleMcpTool<ClientsWithoutPurchaseArgs, unknown> {
  handle(args: ClientsWithoutPurchaseArgs): unknown {
    if (!Number.isInteger(args.days) || args.days < 1 || args.days > 3650) {
      throw new glyvio_core.GlyvioValidationError({ message: 'crm_days_invalid' });
    }
    const limit = Math.min(Math.max(Number.isInteger(args.limit) ? (args.limit as number) : 20, 1), 100);
    const clients = glyvio_core.queryService.find<{ id: string; name: string; last_sale: string | null }>(
      `select c.id, c.name, max(s.created_at) as last_sale
         from client c left join sale s on s.client_id = c.id and s.deleted = false
        where c.deleted = false
        group by c.id, c.name
       having max(s.created_at) is null or max(s.created_at) < now() - (? * interval '1 day')
        order by last_sale asc nulls first
        limit ${limit}`,
      [{ dataType: 'INTEGER', value: args.days }],
    );
    return { clients };
  }
}
```

**Write tool** (no `allowInReadonly`; checks the user, the target and the inputs before saving):

```typescript
interface VisitCreateArgs {
  clientId: string;
  date: string;
  notes?: string;
}

@glyvio_core.McpTool({
  name: 'crm_visit_create',
  description:
    'Schedules an all-day visit to a client for the user. Find the client id with the query tool first. Needs an API key with write access.',
  inputSchema: {
    type: 'object',
    properties: {
      clientId: { type: 'string', description: 'Client id.' },
      date: { type: 'string', description: "Day of the visit, YYYY-MM-DD, in the company's calendar." },
      notes: { type: 'string', description: 'Optional notes, up to 2000 characters.' },
    },
    required: ['clientId', 'date'],
  },
})
export class CrmVisitCreateMcpTool extends glyvio_core.SimpleMcpTool<VisitCreateArgs, unknown> {
  handle(args: VisitCreateArgs): unknown {
    const userId = glyvio_core.sessionService.getCurrentSession().user?.id;
    if (!userId) {
      throw new glyvio_core.GlyvioValidationError({ message: 'crm_visit_requires_user' });
    }
    const day = /^\d{4}-\d{2}-\d{2}$/.test(args.date ?? '')
      ? glyvio_core.DateTime.fromCalendarDay(args.date)
      : undefined;
    if (!day) {
      throw new glyvio_core.GlyvioValidationError({ message: 'crm_visit_date_invalid' });
    }
    // visible to the user? (the query applies the user's permissions)
    const client = glyvio_core.queryService.find<{ id: string; name: string; user_group_id: string }>(
      'select c.id, c.name, c.user_group_id from client c where c.id = ? and c.deleted = false limit 1',
      [{ dataType: 'TEXT', value: (args.clientId ?? '').trim() }],
    )[0];
    if (!client) {
      throw new glyvio_core.GlyvioValidationError({ message: 'crm_visit_client_not_found' });
    }
    const notes = (args.notes ?? '').trim();
    if (notes.length > 2000) {
      throw new glyvio_core.GlyvioValidationError({ message: 'crm_visit_notes_too_long', arguments: { max: '2000' } });
    }
    const id = glyvio_core.uuidService.v4();
    const input: Record<string, unknown> = {
      client_id: client.id,
      user_id: userId,
      user_group_id: client.user_group_id,
      // date-time field of an all-day visit: 00:00 in the company's time zone
      start_time: day.toString(),
    };
    if (notes.length > 0) {
      input.notes = notes;
    }
    glyvio_core.entityService.saveInput(input as unknown as glyvio_structure.Model, 'visit', id);
    return { id, client: client.name, date: args.date };
  }
}
```

Adapt entities, fields and SQL to the plugin's manifest (read them in `manifest.json` and in the generated
`glyvio_entity`/`glyvio_structure` types; never invent a column). Saves go through `entityService`, so the plugin's interceptors run as usual.

### Step 2: Export it from the server entrypoint

In `plugin/server/src/index.ts`:

```typescript
export * from './mcp_tools/crm_visit_mcp_tools';
```

Without the export the file is not in the bundle, the decorator never runs and the tool does not exist.

### Step 3: Build

Run the plugin's build and fix every type error. Do not edit `@types`.

### Step 4: Report

Tell the operator: the tool name(s), read or write, the error codes each one can return, and that the tool only
shows up after the plugin version is published and active in the company. Offer the live check below.

---

## 🔎 Optional live check (operator-driven)

Run it **only** when the operator asks for it **and** supplies, in this conversation: the server base URL, the
`companyId` and an API key (`gly_apk_…`) of a **test** company where the new plugin version is already active. Never
reuse a URL, company or key from an earlier task, never print the key, and never run a write tool against a company
the operator did not explicitly name for that.

```bash
# 1. is the tool listed? (a read-only key lists only allowInReadonly tools)
curl -s -X POST "$SERVER/mcp/$COMPANY_ID" \
  -H "Authorization: Bearer $GLYVIO_API_KEY" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# 2. call it
curl -s -X POST "$SERVER/mcp/$COMPANY_ID" \
  -H "Authorization: Bearer $GLYVIO_API_KEY" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"crm_clients_without_purchase","arguments":{"days":90}}}'
```

The result comes as JSON text in `result.content[0].text`; a tool failure has `result.isError: true` and
`{ "code": …, "message": … }` in the text.

| What you see | Cause |
|---|---|
| Tool missing from `tools/list` | Version not active in the company yet; file not exported in `index.ts`; invalid or duplicated name (ignored silently); write tool listed with a read-only key |
| `-32602` "Tool exige chave com escrita" (`tool_requires_write_key`) | Write tool called with a read-only key |
| `-32602` "Argumentos invalidos: …" | Arguments do not match `type`/`required` of the schema |
| `isError` with your code | Your `GlyvioValidationError` — expected |
| `isError` with `tool_error` | An unexpected exception or a free-text error message (see rule 5); check the server log |
| `isError` with `permission_denied` | The key's user lacks a permission the save requires |
| `isError` with `tool_timeout` / `result_too_large` | Query too slow or result too big: add filters and a limit |
| HTTP 429 | Call rate limit; wait the `Retry-After` seconds |

Report each call as passed or failed with the response; do not declare the tool verified without the `tools/list`
and at least one `tools/call`.
