// Switching several lights as one, as Home Assistant's own area view does: no toggle (it flips each
// light on its own, so lights of mixed states swap), but two buttons of which one shows at a time:
// while any light is on, one that turns them all off; while all are off, one that turns them on.
import type { CardConfigBase } from "../shared/ha.ts";

type Config = CardConfigBase;

const isOn = (entity: string) => ({ condition: "state", entity, state: "on" });

// any of the lights on
export const anyLightOn = (ids: readonly string[]): Config =>
  ids.length === 1 ? isOn(ids[0]) : { condition: "or", conditions: ids.map(isOn) };

// none of them on
export const noLightOn = (ids: readonly string[]): Config => ({
  condition: "not",
  conditions: [anyLightOn(ids)],
});

const lights = (service: "turn_on" | "turn_off", ids: readonly string[]) => ({
  action: "perform-action",
  perform_action: `light.${service}`,
  target: { entity_id: [...ids] },
});

// the two buttons of a poster's or a tile's `control: buttons`: lit while on
export const switchButtons = (ids: readonly string[]): Config[] => [
  {
    icon: "mdi:lightbulb-group",
    value: { count: [...ids] },
    show_value: false,
    rules: [{ above: 1, color: "amber", active: true }],
    tap_action: lights("turn_off", ids),
    visibility: [anyLightOn(ids)],
  },
  {
    icon: "mdi:lightbulb-group-off",
    tap_action: lights("turn_on", ids),
    visibility: [noLightOn(ids)],
  },
];

// the two badges of a heading (a floor's): "all off" while any is on, "all on" while none is
export const switchBadges = (ids: readonly string[], allOn: string, allOff: string): Config[] => [
  {
    value: allOff,
    icon: "mdi:lightbulb-group-off",
    color: "amber",
    tap_action: lights("turn_off", ids),
    visibility: [anyLightOn(ids)],
  },
  {
    value: allOn,
    icon: "mdi:lightbulb-group",
    tap_action: lights("turn_on", ids),
    visibility: [noLightOn(ids)],
  },
];

// the two tiles of a pop-up: the same, as tiles
export const switchTiles = (ids: readonly string[], allOn: string, allOff: string): Config[] => [
  {
    type: "custom:tile-card-pro",
    name: allOff,
    icon: "mdi:lightbulb-group-off",
    color: "amber",
    tap_action: lights("turn_off", ids),
    visibility: [anyLightOn(ids)],
  },
  {
    type: "custom:tile-card-pro",
    name: allOn,
    icon: "mdi:lightbulb-group",
    tap_action: lights("turn_on", ids),
    visibility: [noLightOn(ids)],
  },
];
