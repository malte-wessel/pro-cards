// What keeps the house safe (pure), as Home Assistant's own security panel finds it: by domain and
// device class, never by name. The house's alarm panels, locks, gates and garage doors, detectors
// (smoke, gas, carbon monoxide, a leak, glass breaking, a safety sensor) and cameras, in the order
// of the areas, the ones in no area last, a hidden room's too (hiding a room hides its poster, not
// the house's smoke detector); the doors and windows in no area (the rooms' are the rooms'); and
// each detector's health (a low battery, a fault), from its device's diagnostic entities.
import { domainOf } from "../color.ts";
import { filterGroupsWithListedMembers } from "./groups.ts";
import type { HomeIndex } from "./index.ts";
import { isOpening, type Room } from "./room.ts";

const DETECTOR_CLASSES = new Set([
  "smoke",
  "gas",
  "carbon_monoxide",
  "moisture",
  "glass_break",
  "safety",
]);
// what says a detector needs care: a low battery, a fault
const HEALTH_CLASSES = new Set(["battery", "problem"]);
// what a weather station measures beside its rain sensor (whose class is a leak's: moisture)
const WEATHER_CLASSES = new Set([
  "precipitation",
  "precipitation_intensity",
  "wind_speed",
  "wind_direction",
  "atmospheric_pressure",
]);
const GATE_CLASSES = new Set(["gate", "garage", "door"]);

// whether a room shows among the windows and doors: it has one
export const hasOpenings = (room: Room) => room.windows.length > 0;

export interface HouseSecurity {
  panels: string[];
  detectors: string[];
  cameras: string[];
  // what lets someone in, wherever it is
  locks: string[];
  gates: string[];
  // the doors and windows in no area
  unplaced: string[];
}

export const securityOf = (index: HomeIndex): HouseSecurity => {
  const { hass } = index;
  const ids = [...index.areas.flatMap((area) => index.inArea.get(area.id) ?? []), ...index.noArea];
  const dc = (id: string) => String(hass.states[id]?.attributes?.device_class ?? "");
  const of = (domain: string, from = ids) =>
    filterGroupsWithListedMembers(
      from.filter((id) => domainOf(id) === domain),
      hass.states,
    );
  // a rain sensor: moisture on a weather station, or the integration's own word for it
  const rain = (id: string) => {
    if (dc(id) !== "moisture") return false;
    if (/rain/.test(hass.entities?.[id]?.translation_key ?? "")) return true;
    const device = hass.entities?.[id]?.device_id;
    return (device ? (index.byDevice.get(device) ?? []) : []).some(
      (o) => domainOf(o) === "weather" || WEATHER_CLASSES.has(dc(o)),
    );
  };
  return {
    panels: of("alarm_control_panel"),
    detectors: of("binary_sensor").filter((id) => DETECTOR_CLASSES.has(dc(id)) && !rain(id)),
    cameras: of("camera"),
    locks: of("lock"),
    gates: of("cover").filter((id) => GATE_CLASSES.has(dc(id))),
    unplaced: of("binary_sensor", index.noArea).filter((id) => isOpening(index, id)),
  };
};

// a detector's health: its device's battery and fault sensors (diagnostic ones too), not hidden
export const healthOf = (index: HomeIndex, detector: string): string[] => {
  const { hass } = index;
  const device = hass.entities?.[detector]?.device_id;
  if (!device) return [];
  return (index.byDevice.get(device) ?? []).filter(
    (id) =>
      id !== detector &&
      domainOf(id) === "binary_sensor" &&
      !hass.entities?.[id]?.hidden &&
      !!hass.states[id] &&
      HEALTH_CLASSES.has(String(hass.states[id]?.attributes?.device_class ?? "")),
  );
};

// whether the detector is its device's only one (it can take the device's name)
export const onlyDetector = (index: HomeIndex, detector: string, detectors: string[]) => {
  const device = index.hass.entities?.[detector]?.device_id;
  return (
    !!device &&
    detectors.filter((id) => index.hass.entities?.[id]?.device_id === device).length === 1
  );
};
