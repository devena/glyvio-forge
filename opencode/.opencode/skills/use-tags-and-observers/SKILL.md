---
name: use-tags-and-observers
description: "Reads and changes the tags and observers of any record the right way: tag_<key>/observer_<userId> operations on save (never the tags/observers fields), model.tags/model.observers with saveList, entityService.updateTags/updateObservers, creating Tag and TagGroup records (exclusive groups, key unique per entity, who may apply a tag), filtering by tag, and the fact that an observer can read the record."
---
<!-- Generated from src/skills/use-tags-and-observers/SKILL.md by tools/generate.py. Edit the source, not this file. -->
# Agent Skill: Tags and Observers

Every entity has two framework fields, both JSON arrays of strings:

| Field | Holds | Means |
| --- | --- | --- |
| `tags` | `Tag.key` values | classification of the record |
| `observers` | `AppUser.id` values | users who follow the record, **and can read it even outside its `user_group_id`** |

## ⚠️ The rule: never write `tags` or `observers` directly

The server **drops** `tags` and `observers` from every save. Each change is an operation in the
saved values instead:

| Operation | Effect |
| --- | --- |
| `tag_<key>: true` / `false` | add / remove the tag whose `key` is `<key>` |
| `observer_<userId>: true` / `false` | add / remove that user |

The server rebuilds both arrays from the stored value plus these operations. Silent cases (no error):

- a `tag_<key>` whose tag does not exist for **this entity** (`Tag.entityName`) is ignored;
- a tag the current user may not apply is ignored — only an admin or a member of the tag's
  `user_group_id` can apply it;
- an `observer_<id>` that is not an existing user is ignored.

So after a save that matters, read the record back if you must be sure the tag/observer landed.

**Exclusive groups:** tags with the same `tagGroupId` exclude each other — adding one removes the other
tags of its group from the record (e.g. `PRIORITY:HIGH` replaces `PRIORITY:LOW`).

---

## 🧩 Changing tags and observers in code

**1. Through the model (preferred when you already hold the model).** Edit the arrays and save the model;
the Core compares them with the values loaded (`getInitialTags()` / `getInitialObservers()`) and sends
only the `tag_` / `observer_` differences.

```typescript
// app (async) — server is the same without await
const task = await QueryBuilder.fromEntity<glyvio_entity.Task>(glyvio_structure.AllEntities.task)
  .addFilterOperator(glyvio_structure.AllEntities.task.id, taskId)
  .findFirst();
task!.tags = [...(task!.tags ?? []).filter((k) => k != 'PRIORITY:LOW'), 'PRIORITY:HIGH'];
task!.observers = [...new Set([...(task!.observers ?? []), managerUserId])];
await glyvio_core.entityService.saveList([task!]);
```

A model created with `.new(...)` starts with empty initial arrays, so its `tags`/`observers` are sent as
additions.

**2. Replace the whole set.** `entityService.updateTags(structureName, id, keys)` and
`entityService.updateObservers(structureName, id, userIds)` exist in the app (async) and the server
(sync). They make the record carry exactly the given list: tags of that entity not in `keys` are
removed, users not in `userIds` are removed. Use them for "set the tags to …" screens; for "add one tag"
use pattern 1 or 3.

```typescript
await glyvio_core.entityService.updateTags('client', clientId, ['VIP', 'ACTIVE']);
```

**3. Raw input (no model at hand, inside a batch, workflow steps).** Put the operations in the input map:

```typescript
glyvio_core.entityService.saveList([
  {
    structureName: glyvio_structure.AllEntities.task.getStructureName(),
    id: taskId,
    input: { 'tag_PRIORITY:HIGH': true, tag_BLOCKED: false, [`observer_${userId}`]: true },
  },
]);
```

Do not put `tags: [...]` or `observers: [...]` in `input`: they are discarded without an error.

---

## 🏷️ Creating tags and groups

A tag is a `glyvio_entity.Tag` record:

| Field | |
| --- | --- |
| `entityName` | structure name of the entity it applies to (`task`, `client`, …) |
| `key` | what goes into `tags` and into `tag_<key>`. **Unique per entity** among non-deleted tags (`server_core_duplicated_value` on repeat). The app's tag screen generates a UUID; plugins usually use readable keys like `PRIORITY:HIGH` |
| `name`, `color` | label and color (hex) |
| `userGroupId` | who can apply it: `core_public` (the app's default) for everyone, a team group, or a user's personal group |
| `tagGroupId` | optional `glyvio_entity.TagGroup` (only `name`); tags of one group are mutually exclusive |

```typescript
const group = await glyvio_entity.TagGroup.new({ name: 'Priority' });
const high = await glyvio_entity.Tag.new({
  entityName: 'task', key: 'PRIORITY:HIGH', name: 'High', color: '#E53935',
  userGroupId: 'core_public', tagGroupId: group.id,
});
await glyvio_core.entityService.saveList([group, high]);
```

Before creating, look the key up (`Tag` filtered by `entityName` + `key` + `deleted = false`) so a second
run does not fail on the unique index. For tags every company must have, create them idempotently on
plugin activation / first use, or seed them in a `dbVersions[].data[]` row (remember `data[]` runs once
per company).

---

## 🔎 Reading and filtering

- The record's `tags` / `observers` come back with the model (`model.tags`, `model.observers`).
- Filter by tag with `addFilterIN(glyvio_structure.AllEntities.<entity>.tags, [key])` (records carrying
  that key). One query per tag column is the pattern of the CRM tag kanban.
- List the tags offered for an entity: `Tag` filtered by `entityName` and `deleted = false`; join
  `TagGroup` for the group name.
- In forms, the Core designs `TagsDesign` and `ObserversDesign` edit these fields; their values go through
  the same model diff on save.

---

## ✅ Checklist

- [ ] No `tags` / `observers` assignment in raw input — only `tag_<key>` / `observer_<id>`.
- [ ] The tag exists for **this** entity and the acting user may apply it (or the save runs as admin/system).
- [ ] Exclusive behaviour comes from `tagGroupId`, not from code removing siblings by hand.
- [ ] Tag creation checks the key first (unique per entity).
- [ ] Adding an observer is intended to grant read access to that user.
