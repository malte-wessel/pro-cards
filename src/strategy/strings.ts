// The strategy's words, in English and German while its design settles. They move into
// src/i18n/ (all languages) once it has; until then another language reads the English.
import { langOf } from "../shared/format.ts";
import type { HomeAssistant } from "../shared/ha.ts";

const en = {
  home: "Home",
  other_rooms: "Other rooms",
  light: "Light",
  shading: "Shading",
  heating: "Heating",
  more: "More",
  occupied: "Occupied",
  open: "Open",
  open_heating: "Open · heating",
  all_off: "All off",
  all_on: "All on",
  lights: "Lights",
  lights_on: "Lights on",
  lamps: "Lamps",
  climate: "Climate",
  windows: "Windows",
  history: "History",
  temperature: "Temperature",
  scenes: "Scenes",
  all_shades: "All shades",
  windows_open: "Open",
  rooms_heating: "Heating",
  manual: "Manual",
  heating_off: "Off",
  resume: "Back to schedule",
  covers: "Covers",
  outside: "Outside",
  covers_open: "Open",
  moving: "Moving",
  of_open: "of {n} open",
  all_up: "All up",
  all_down: "All down",
};

type Key = keyof typeof en;

const de: Record<Key, string> = {
  home: "Zuhause",
  other_rooms: "Weitere Räume",
  light: "Licht",
  shading: "Beschattung",
  heating: "Heizung",
  more: "Weiteres",
  occupied: "Belegt",
  open: "Offen",
  open_heating: "Offen · Heizung an",
  all_off: "Alle aus",
  all_on: "Alle an",
  lights: "Licht",
  lights_on: "Lichter an",
  lamps: "Lampen",
  climate: "Klima",
  windows: "Fenster",
  history: "Verlauf",
  temperature: "Temperatur",
  scenes: "Szenen",
  all_shades: "Alle Rollos",
  windows_open: "Offen",
  rooms_heating: "Heizt",
  manual: "Manuell",
  heating_off: "Aus",
  resume: "Zurück zum Zeitplan",
  covers: "Rollläden",
  outside: "Draußen",
  covers_open: "Offen",
  moving: "Fährt",
  of_open: "von {n} offen",
  all_up: "Alle auf",
  all_down: "Alle zu",
};

const TABLES: Record<string, Record<Key, string>> = { en, de };

export const st = (hass: Pick<HomeAssistant, "locale"> | null | undefined, key: Key): string => {
  const tag = langOf(hass as HomeAssistant).toLowerCase();
  return (TABLES[tag] ?? TABLES[tag.split("-")[0]] ?? en)[key];
};
