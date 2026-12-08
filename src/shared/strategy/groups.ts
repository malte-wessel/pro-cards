// Group members (pure): the entities a group stands for, and a list with every device once.
// `filterGroupsWithListedMembers` is ported from the Home Assistant frontend (src/data/group.ts,
// Apache-2.0, 2026.12), so a count here agrees with Home Assistant's own home summary.
import type { HassEntities, HassEntity } from "../ha.ts";

// a group's members (the core group framework's `group_entities`: groups, MQTT, ZHA, WLED; the
// light group helper's and a Hue room's or zone's `entity_id`), or undefined for no group
export const membersOf = (st: HassEntity | undefined): string[] | undefined => {
  const ids = st?.attributes?.group_entities ?? st?.attributes?.entity_id;
  return Array.isArray(ids) ? ids.map(String) : undefined;
};

// whether an entity stands for others (a group of any kind, a Hue room or zone)
export const isGroup = (st: HassEntity | undefined) =>
  !!membersOf(st) || st?.attributes?.is_hue_group === true;

// `ids` without the groups that have a member in `ids`, at any depth (a group in between that is
// not listed still counts). A group with none of its members listed stays, so hiding the bulbs
// and showing their group still counts it once.
export const filterGroupsWithListedMembers = (ids: string[], states: HassEntities): string[] => {
  const listed = new Set(ids);
  const hasListedDescendant = (groupId: string): boolean => {
    const seen = new Set([groupId]);
    const queue = [groupId];
    while (queue.length) {
      for (const member of membersOf(states[queue.shift() as string]) ?? []) {
        if (seen.has(member)) continue;
        if (listed.has(member)) return true;
        seen.add(member);
        queue.push(member);
      }
    }
    return false;
  };
  return ids.filter((id) => {
    if (!hasListedDescendant(id)) return true;
    // a dropped group no longer counts as listed: of two groups that hold each other one stays
    listed.delete(id);
    return false;
  });
};
