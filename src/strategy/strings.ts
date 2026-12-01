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
  all_shades: "All shades",
  windows_open: "Open",
  rooms_heating: "Heating",
  manual: "Manual",
  heating_off: "Off",
  resume: "Back to schedule",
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
  all_off: "Alles aus",
  all_shades: "Alle Rollos",
  windows_open: "Offen",
  rooms_heating: "Heizt",
  manual: "Manuell",
  heating_off: "Aus",
  resume: "Zurück zum Zeitplan",
};

const TABLES: Record<string, Record<Key, string>> = { en, de };

export const st = (hass: Pick<HomeAssistant, "locale"> | null | undefined, key: Key): string => {
  const tag = langOf(hass as HomeAssistant).toLowerCase();
  return (TABLES[tag] ?? TABLES[tag.split("-")[0]] ?? en)[key];
};
