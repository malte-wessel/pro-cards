// The house as the registries describe it (pure), worked out once per generate: the floors and
// areas in the order the user arranged them, and for each area the entities in it. An entity is
// in its own area, else in its device's, else in its parent device's (a power strip's outlet).
// Hidden entities, configuration and diagnostic entities and entities without a state (not loaded)
// are in none.
import { domainOf } from "../color.ts";
import type { HomeAssistant } from "../ha.ts";
import type { StrategyOptions } from "./options.ts";

// the slice of hass the strategy reads
export type StrategyHass = Pick<
  HomeAssistant,
  "states" | "entities" | "devices" | "areas" | "floors" | "config" | "locale"
>;

export interface FloorInfo {
  id: string;
  name: string;
  icon: string | null;
}

export interface AreaInfo {
  id: string;
  name: string;
  icon: string | null;
  floor: string | null;
  temperature: string | null;
}

export interface HomeIndex {
  hass: StrategyHass;
  options: StrategyOptions;
  floors: FloorInfo[];
  areas: AreaInfo[];
  // area id → its entities, by entity id
  inArea: Map<string, string[]>;
  // the entities in no area (a Zigbee group, a light group helper nobody placed)
  noArea: string[];
  // the devices that move around themselves (they have a device tracker: a car, a phone)
  tracked: Set<string>;
  // device id → all its entities (hidden ones too)
  byDevice: Map<string, string[]>;
}

// the area an entity is in: its own, else its device's, else its parent device's
export const areaOfEntity = (hass: StrategyHass, id: string): string | null => {
  const entry = hass.entities?.[id];
  if (!entry) return null;
  if (entry.area_id) return entry.area_id;
  const device = entry.device_id ? hass.devices?.[entry.device_id] : undefined;
  if (device?.area_id) return device.area_id;
  const parent = device?.parent_device_id ? hass.devices?.[device.parent_device_id] : undefined;
  return parent?.area_id ?? null;
};

export const buildIndex = (hass: StrategyHass, options: StrategyOptions): HomeIndex => {
  const floors: FloorInfo[] = Object.entries(hass.floors ?? {}).map(([id, f]) => ({
    id: f.floor_id ?? id,
    name: f.name ?? id,
    icon: f.icon ?? null,
  }));
  const areas: AreaInfo[] = Object.entries(hass.areas ?? {}).map(([id, a]) => ({
    id: a.area_id ?? id,
    name: a.name ?? id,
    icon: a.icon ?? null,
    floor: a.floor_id ?? null,
    temperature: a.temperature_entity_id ?? null,
  }));
  const inArea = new Map<string, string[]>(areas.map((a) => [a.id, []]));
  const noArea: string[] = [];
  const tracked = new Set<string>();
  const byDevice = new Map<string, string[]>();
  const ids = Object.keys(hass.entities ?? {}).sort();
  for (const id of ids) {
    const entry = hass.entities?.[id];
    if (!entry) continue;
    if (entry.device_id) {
      const list = byDevice.get(entry.device_id);
      if (list) list.push(id);
      else byDevice.set(entry.device_id, [id]);
      if (domainOf(id) === "device_tracker") tracked.add(entry.device_id);
    }
    if (entry.hidden || entry.entity_category) continue;
    if (!hass.states[id]) continue;
    const area = areaOfEntity(hass, id);
    if (area) inArea.get(area)?.push(id);
    else noArea.push(id);
  }
  return { hass, options, floors, areas, inArea, noArea, tracked, byDevice };
};
