// Demo home: a small set of entities with plausible states, deterministic history and a slow drift,
// so every example on the docs site is live without a real Home Assistant.
import type {
  ForecastEntry,
  HassEntity,
  HassEntities,
  StatisticMetadata,
  StatisticsResult,
  WeatherForecastType,
} from "../../../../src/shared/ha.ts";
import { parseHms } from "../../../../src/shared/countdown.ts";
import { GARDEN_SNAPSHOT } from "./camera.ts";
import { MALTE_PHOTO } from "./malte.ts";
import { isMeter, METERS, readingAt, statistics, statisticsMetadata } from "./meters.ts";
import { SCHEDULE_WEEKS, scheduleState } from "./schedules.ts";

// an entity of the demo home: its initial state plus how its history and drift are generated
export interface EntityDef {
  id: string;
  state: string;
  attributes: Record<string, unknown>;
  kind: string;
  noise?: number;
  min?: number;
  max?: number;
  decimals?: number;
  duty?: number;
  // a timer that starts again when it runs out (the docs keep one counting down)
  loop?: boolean;
}
export type EntityExtra = Partial<
  Pick<EntityDef, "noise" | "min" | "max" | "decimals" | "duty" | "loop">
>;

// one compact history row, as `history/history_during_period` returns it
export interface HistoryPoint {
  s: string;
  lu: number;
}
export type HistoryResult = Record<string, HistoryPoint[]>;

export interface World {
  states: HassEntities;
  defs: Record<string, EntityDef>;
  get(id: string): HassEntity | undefined;
  set(id: string, state?: string | number, attributes?: Record<string, unknown>): void;
  subscribe(fn: () => void): () => void;
  history(ids: string[], start: number, end: number): HistoryResult;
  // the forecast of a weather entity (`weather/subscribe_forecast`); null when it has none
  forecast(id: string, type: WeatherForecastType): ForecastEntry[] | null;
  // the energy meters' long-term statistics (`recorder/statistics_during_period`), in `unit`
  statistics(
    ids: string[],
    start: number,
    end: number,
    period: string,
    types: string[],
    unit?: string,
  ): StatisticsResult;
  statisticsMetadata(ids: string[]): StatisticMetadata[];
  start(): void;
  // no more drift (the tests: what they draw never depends on chance or on how long they ran)
  stop(): void;
  // drops the histories and forecasts drawn so far (the tests: after they set states of their own)
  forget(): void;
  // the schedule helpers' states from their weeks now (after a week changed, and as time runs):
  // whether one changed (its listeners are told)
  syncSchedules(): boolean;
  _timer?: ReturnType<typeof setInterval>;
  _timers?: ReturnType<typeof setInterval>;
}

const now = () => Date.now();
const iso = (t: number) => new Date(t).toISOString();

// deterministic pseudo random per entity id
const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
const rng = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// daily shapes: value offset as a function of local hour (0..24), 0 at "current" hour is applied by the caller
const shapes: Record<string, (h: number) => number> = {
  temperature: (h) => Math.sin(((h - 9) / 24) * Math.PI * 2) * 4,
  indoor: (h) => Math.sin(((h - 10) / 24) * Math.PI * 2) * 1.2,
  humidity: (h) => -Math.sin(((h - 9) / 24) * Math.PI * 2) * 12,
  wind: (h) => Math.max(0, Math.sin(((h - 8) / 24) * Math.PI * 2)) * 8,
  pressure: (h) => Math.sin((h / 24) * Math.PI * 4) * 1.5,
  uv: (h) => Math.max(0, Math.sin(((h - 6) / 12) * Math.PI)) * 6,
  co2: (h) => (h > 21 || h < 7 ? 350 : h > 17 ? 200 : 0),
  power: (h) => (h > 6 && h < 9 ? 900 : h > 17 && h < 22 ? 1400 : 0),
  solar: (h) => Math.max(0, Math.sin(((h - 6) / 13) * Math.PI)) * 4.2,
  grid: (h) =>
    600 - Math.max(0, Math.sin(((h - 6) / 13) * Math.PI)) * 2400 + (h > 17 && h < 22 ? 900 : 0),
  battery: () => 0,
  flat: () => 0,
};
const E: Record<string, EntityDef> = {}; // entity definitions: id → { state, attributes, kind, noise, min, max, decimals }
const def = (
  id: string,
  state: string | number,
  attributes: Record<string, unknown> = {},
  kind = "flat",
  extra: EntityExtra = {},
) => {
  E[id] = { id, state: String(state), attributes, kind, ...extra };
};

// weather station
def(
  "sensor.outdoor_temperature",
  17.4,
  {
    unit_of_measurement: "°C",
    device_class: "temperature",
    state_class: "measurement",
    friendly_name: "Outdoor temperature",
  },
  "temperature",
  { noise: 0.3, decimals: 1 },
);
def(
  "sensor.outdoor_humidity",
  71,
  { unit_of_measurement: "%", device_class: "humidity", friendly_name: "Outdoor humidity" },
  "humidity",
  { noise: 1, min: 20, max: 100 },
);
def(
  "sensor.dew_point",
  12.1,
  { unit_of_measurement: "°C", device_class: "temperature", friendly_name: "Dew point" },
  "temperature",
  { noise: 0.2, decimals: 1 },
);
def(
  "sensor.wind_speed",
  9.4,
  { unit_of_measurement: "km/h", device_class: "wind_speed", friendly_name: "Wind speed" },
  "wind",
  { noise: 2.5, min: 0, decimals: 1 },
);
def(
  "sensor.wind_gust",
  18.2,
  { unit_of_measurement: "km/h", device_class: "wind_speed", friendly_name: "Wind gust" },
  "wind",
  { noise: 5, min: 0, decimals: 1 },
);
def(
  "sensor.wind_direction",
  225,
  { unit_of_measurement: "°", icon: "mdi:compass-outline", friendly_name: "Wind direction" },
  "flat",
  // swings by up to 60° a step so the wind card visibly turns
  { noise: 120, min: 0, max: 360, decimals: 0 },
);
def(
  "sensor.pressure",
  1016.3,
  {
    unit_of_measurement: "hPa",
    device_class: "atmospheric_pressure",
    friendly_name: "Air pressure",
  },
  "pressure",
  { noise: 0.2, decimals: 1 },
);
def("sensor.uv_index", 3.2, { unit_of_measurement: "UV index", friendly_name: "UV index" }, "uv", {
  noise: 0.1,
  min: 0,
  max: 11,
  decimals: 1,
});
def(
  "sensor.rain_rate",
  0,
  {
    unit_of_measurement: "mm/h",
    device_class: "precipitation_intensity",
    friendly_name: "Rain rate",
  },
  "flat",
  { noise: 0, min: 0, decimals: 1 },
);
def(
  "sensor.illuminance",
  24600,
  { unit_of_measurement: "lx", device_class: "illuminance", friendly_name: "Illuminance" },
  "lux",
  { noise: 0, min: 0.1, decimals: 0 },
);
def(
  "sensor.weather_station_battery",
  84,
  { unit_of_measurement: "%", device_class: "battery", friendly_name: "Weather station battery" },
  "battery",
  { noise: 0, min: 0, max: 100, decimals: 0 },
);
def(
  "sensor.rain_rate_roof",
  2.4,
  {
    unit_of_measurement: "mm/h",
    device_class: "precipitation_intensity",
    friendly_name: "Roof rain rate",
  },
  "flat",
  { noise: 0.8, min: 0, decimals: 1 },
);
def(
  "sensor.rain_today",
  3.6,
  { unit_of_measurement: "mm", device_class: "precipitation", friendly_name: "Rain today" },
  "flat",
  { noise: 0.2, min: 3.6, decimals: 1 },
);
def("binary_sensor.rain", "off", { device_class: "moisture", friendly_name: "Rain" }, "binary", {
  duty: 0.2,
});
def("sun.sun", "above_horizon", { friendly_name: "Sun", elevation: 38.2, azimuth: 190.4 });
def("weather.home", "partlycloudy", {
  friendly_name: "Home",
  temperature: 17.4,
  temperature_unit: "°C",
  apparent_temperature: 16.1,
  dew_point: 12.1,
  humidity: 71,
  pressure: 1016.3,
  pressure_unit: "hPa",
  wind_speed: 9.4,
  wind_speed_unit: "km/h",
  wind_bearing: 225,
  wind_gust_speed: 18.2,
  cloud_coverage: 45,
  uv_index: 3.2,
  visibility: 14,
  visibility_unit: "km",
  precipitation_unit: "mm",
  supported_features: 7, // daily + hourly + twice-daily forecasts
  attribution: "Demo data",
});

// rooms
def(
  "sensor.living_room_temperature",
  21.6,
  {
    unit_of_measurement: "°C",
    device_class: "temperature",
    friendly_name: "Living room temperature",
  },
  "indoor",
  { noise: 0.1, decimals: 1 },
);
def(
  "sensor.living_room_humidity",
  48,
  { unit_of_measurement: "%", device_class: "humidity", friendly_name: "Living room humidity" },
  "humidity",
  { noise: 0.5, min: 20, max: 100, decimals: 0 },
);
def(
  "sensor.living_room_co2",
  742,
  { unit_of_measurement: "ppm", device_class: "carbon_dioxide", friendly_name: "Living room CO₂" },
  "co2",
  { noise: 15, min: 400, decimals: 0 },
);
def(
  "sensor.living_room_pm25",
  14,
  { unit_of_measurement: "µg/m³", device_class: "pm25", friendly_name: "Living room PM2.5" },
  "flat",
  { noise: 1, min: 2, max: 60, decimals: 0 },
);
def(
  "sensor.outdoor_aqi",
  64,
  { device_class: "aqi", friendly_name: "Air quality index", icon: "mdi:air-filter" },
  "flat",
  { noise: 3, min: 10, max: 180, decimals: 0 },
);
def(
  "sensor.kitchen_temperature",
  22.3,
  { unit_of_measurement: "°C", device_class: "temperature", friendly_name: "Kitchen temperature" },
  "indoor",
  { noise: 0.1, decimals: 1 },
);
def(
  "sensor.kitchen_humidity",
  55,
  { unit_of_measurement: "%", device_class: "humidity", friendly_name: "Kitchen humidity" },
  "humidity",
  { noise: 0.5, min: 20, max: 100, decimals: 0 },
);
def(
  "sensor.bathroom_temperature",
  23.1,
  { unit_of_measurement: "°C", device_class: "temperature", friendly_name: "Bathroom temperature" },
  "indoor",
  { noise: 0.1, decimals: 1 },
);
def(
  "sensor.bathroom_humidity",
  68,
  { unit_of_measurement: "%", device_class: "humidity", friendly_name: "Bathroom humidity" },
  "humidity",
  { noise: 1, min: 20, max: 100, decimals: 0 },
);
def(
  "sensor.bedroom_temperature",
  19.2,
  { unit_of_measurement: "°C", device_class: "temperature", friendly_name: "Bedroom temperature" },
  "indoor",
  { noise: 0.1, decimals: 1 },
);
def(
  "sensor.office_temperature",
  24.8,
  { unit_of_measurement: "°C", device_class: "temperature", friendly_name: "Office temperature" },
  "indoor",
  { noise: 0.1, decimals: 1 },
);
def(
  "sensor.office_co2",
  1180,
  { unit_of_measurement: "ppm", device_class: "carbon_dioxide", friendly_name: "Office CO₂" },
  "co2",
  { noise: 20, min: 400, decimals: 0 },
);
def(
  "sensor.hallway_temperature",
  20.4,
  { unit_of_measurement: "°C", device_class: "temperature", friendly_name: "Hallway temperature" },
  "indoor",
  { noise: 0.1, decimals: 1 },
);

// lights & switches
def("light.living_room", "on", {
  friendly_name: "Living room",
  brightness: 180,
  // a warm white in its own colour (the poster's light kind glows in it)
  color_mode: "hs",
  hs_color: [30, 58],
  rgb_color: [255, 175, 107],
  supported_color_modes: ["hs"],
});
def("light.kitchen", "off", { friendly_name: "Kitchen", supported_color_modes: ["brightness"] });
// answers its services after a moment (see SLOW in hass.ts): shows a control's pending ghost
def("light.attic", "on", {
  friendly_name: "Attic",
  brightness: 120,
  color_mode: "brightness",
  supported_color_modes: ["brightness"],
});
def("light.dining_table", "on", {
  friendly_name: "Dining table",
  brightness: 120,
  supported_color_modes: ["brightness"],
});
def("light.bedroom", "off", { friendly_name: "Bedroom", supported_color_modes: ["brightness"] });
def("light.office", "on", {
  friendly_name: "Office",
  brightness: 255,
  supported_color_modes: ["brightness"],
});
def("light.hallway", "off", { friendly_name: "Hallway", supported_color_modes: ["onoff"] });
// a group of lights: its members in `entity_id` (a heading's count badge reads how many are on);
// a group, not a light, so templates that count the lights do not count it too
def("group.downstairs_lights", "on", {
  friendly_name: "Downstairs lights",
  icon: "mdi:lightbulb-group",
  entity_id: ["light.living_room", "light.kitchen", "light.dining_table", "light.hallway"],
});
def("light.desk_lamp", "on", {
  friendly_name: "Desk lamp",
  brightness: 90,
  supported_color_modes: ["brightness"],
});
def("light.garden", "off", { friendly_name: "Garden", supported_color_modes: ["onoff"] });
// a smart plug, with its power on the same device
def("switch.coffee_machine", "off", { device_class: "outlet", friendly_name: "Coffee machine" });
def(
  "sensor.coffee_machine_power",
  0,
  { unit_of_measurement: "W", device_class: "power", friendly_name: "Coffee machine power" },
  "power",
  { noise: 0, min: 0, decimals: 0 },
);
def("switch.garden_pump", "off", { friendly_name: "Garden pump" });

// covers & climate
def("cover.living_room_blinds", "open", {
  friendly_name: "Living room blinds",
  device_class: "shutter",
  current_position: 60,
});
def("cover.bedroom_blinds", "closed", {
  friendly_name: "Bedroom blinds",
  device_class: "shutter",
  current_position: 0,
});
def("cover.office_blinds", "open", {
  friendly_name: "Office blinds",
  device_class: "shutter",
  current_position: 40,
});
def("cover.awning", "open", {
  friendly_name: "Awning",
  device_class: "awning",
  current_position: 65,
});
def("cover.garage_door", "closed", { friendly_name: "Garage door", device_class: "garage" });
def("cover.patio_blind", "open", {
  friendly_name: "Patio blind",
  device_class: "blind",
  current_position: 60,
  current_tilt_position: 40,
});
def("cover.bedroom_curtain", "open", {
  friendly_name: "Bedroom curtain",
  device_class: "curtain",
  current_position: 70,
});
def("cover.driveway_gate", "closed", {
  friendly_name: "Driveway gate",
  device_class: "gate",
  current_position: 0,
});
// a cover without a device class (a poster draws it by its `variant`)
def("cover.workshop_door", "closed", { friendly_name: "Workshop door", current_position: 0 });
def("climate.living_room", "heat", {
  friendly_name: "Living room thermostat",
  temperature: 21,
  current_temperature: 21.6,
  hvac_action: "heating",
  hvac_modes: ["off", "heat", "auto"],
  min_temp: 5,
  max_temp: 30,
  target_temp_step: 0.5,
  preset_modes: ["none", "eco", "comfort", "boost"],
  preset_mode: "comfort",
  fan_modes: ["auto", "low", "high"],
  fan_mode: "auto",
  swing_modes: ["off", "vertical", "horizontal", "both"],
  swing_mode: "off",
});
def("climate.bedroom", "off", {
  friendly_name: "Bedroom thermostat",
  temperature: 18,
  current_temperature: 19.2,
  hvac_action: "off",
  hvac_modes: ["off", "heat", "auto"],
  min_temp: 5,
  max_temp: 30,
  target_temp_step: 0.5,
  preset_modes: ["none", "eco", "comfort", "boost"],
  preset_mode: "eco",
});

// fans, locks, helpers (controls)
def("fan.living_room", "on", {
  friendly_name: "Living room fan",
  percentage: 66,
  percentage_step: 33.333,
  preset_modes: ["auto", "sleep"],
  preset_mode: null,
  oscillating: false,
  direction: "forward",
});
def("fan.bedroom", "off", { friendly_name: "Bedroom fan", percentage: 0, percentage_step: 25 });
def("fan.bathroom", "on", { friendly_name: "Bathroom fan" });
def("lock.front_door", "locked", { friendly_name: "Front door" });
// the alarm: armed and disarmed without a code (a hold on the poster)
def("alarm_control_panel.home", "disarmed", {
  friendly_name: "Alarm",
  code_arm_required: false,
  code_format: null,
  // arm home, away and night
  supported_features: 7,
});
// the garden camera: a snapshot of the garden as its picture
def("camera.garden", "idle", {
  friendly_name: "Garden camera",
  entity_picture: GARDEN_SNAPSHOT,
});
def("lock.garage_side_door", "unlocked", { friendly_name: "Garage side door" });
// the shed is offline: its devices show how a control greys out while its entity is unavailable
def("light.shed", "unavailable", { friendly_name: "Shed light" });
def("switch.shed_heater", "unavailable", { friendly_name: "Shed heater" });
def("climate.shed", "unavailable", { friendly_name: "Shed thermostat" });
def("cover.shed_door", "unavailable", { friendly_name: "Shed door" });
def("lock.shed", "unavailable", { friendly_name: "Shed lock" });
def("select.shed_program", "unavailable", { friendly_name: "Shed program" });
def("input_number.target_humidity", 55, {
  friendly_name: "Target humidity",
  icon: "mdi:water-percent",
  min: 30,
  max: 70,
  step: 5,
  unit_of_measurement: "%",
});
def("input_number.heating_boost", 30, {
  friendly_name: "Heating boost",
  icon: "mdi:radiator",
  min: 0,
  max: 120,
  step: 15,
  unit_of_measurement: "min",
});
def("number.ev_charge_limit", 80, {
  friendly_name: "EV charge limit",
  icon: "mdi:battery-charging-80",
  min: 50,
  max: 100,
  step: 5,
  unit_of_measurement: "%",
});
def("input_select.house_mode", "Home", {
  friendly_name: "House mode",
  icon: "mdi:home-switch",
  options: ["Home", "Away", "Night", "Guest"],
});
def("select.thermostat_schedule", "Comfort", {
  friendly_name: "Thermostat schedule",
  icon: "mdi:calendar-clock",
  options: ["Eco", "Comfort", "Boost"],
});
def("input_button.ring_doorbell", "2026-09-20T18:12:00+00:00", {
  friendly_name: "Ring doorbell",
  icon: "mdi:bell-ring",
});
def("button.restart_router", "2026-09-20T18:12:00+00:00", {
  friendly_name: "Restart router",
  icon: "mdi:router-wireless",
});

// people & modes
// a person's picture (show_entity_picture): Malte's photo, a drawn portrait for Sam; Kim has none,
// so shows the icon
const avatar = (bg: string, skin: string, shirt: string, hair: string, hairPath: string) =>
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/>` +
      `<path d="M10 64c0-13 10-20 22-20s22 7 22 20z" fill="${shirt}"/>` +
      `<rect x="27" y="34" width="10" height="12" rx="3" fill="${skin}"/>` +
      `<circle cx="32" cy="27" r="12" fill="${skin}"/><path d="${hairPath}" fill="${hair}"/></svg>`,
  );
def("person.malte", "home", {
  friendly_name: "Malte",
  entity_picture: MALTE_PHOTO,
  user_id: "demo-malte",
});
def("person.sam", "not_home", {
  friendly_name: "Sam",
  entity_picture: avatar(
    "#e8b27a",
    "#c68c5f",
    "#6b4c9a",
    "#2a1f1a",
    "M19 33c-2-13 4-21 13-21s15 8 13 21l-2-9c-6 0-12-3-15-7-2 4-5 6-7 7z",
  ),
  user_id: "demo-sam",
});
def("person.kim", "home", { friendly_name: "Kim", user_id: "demo-kim" });
def("input_boolean.night_mode", "off", { friendly_name: "Night mode", icon: "mdi:weather-night" });
def("input_boolean.vacation_mode", "off", { friendly_name: "Vacation mode", icon: "mdi:beach" });
def("input_boolean.guest_mode", "on", { friendly_name: "Guest mode", icon: "mdi:account-group" });
def("input_boolean.away_mode", "off", {
  friendly_name: "Away mode",
  icon: "mdi:home-export-outline",
});

// windows & doors
def(
  "binary_sensor.window_kitchen",
  "on",
  { device_class: "window", friendly_name: "Kitchen window" },
  "binary",
  { duty: 0.3 },
);
def(
  "binary_sensor.window_bedroom",
  "off",
  { device_class: "window", friendly_name: "Bedroom window" },
  "binary",
  { duty: 0.1 },
);
def(
  "binary_sensor.window_office",
  "off",
  { device_class: "window", friendly_name: "Office window" },
  "binary",
  { duty: 0.15 },
);
def(
  "binary_sensor.window_bathroom",
  "on",
  { device_class: "window", friendly_name: "Bathroom window" },
  "binary",
  { duty: 0.4 },
);
def(
  "binary_sensor.door_front",
  "off",
  { device_class: "door", friendly_name: "Front door" },
  "binary",
  { duty: 0.05 },
);
def(
  "binary_sensor.motion_hallway",
  "off",
  { device_class: "motion", friendly_name: "Hallway motion" },
  "binary",
  { duty: 0.2 },
);

// safety: a smoke detector and a leak sensor, both clear
def(
  "binary_sensor.smoke_hallway",
  "off",
  { device_class: "smoke", friendly_name: "Hallway smoke" },
  "binary",
  { duty: 0 },
);
def(
  "binary_sensor.water_leak_bathroom",
  "off",
  { device_class: "moisture", friendly_name: "Bathroom leak" },
  "binary",
  { duty: 0 },
);

// a phone's battery from a template sensor: no device class
def("sensor.phone_battery", 15, {
  unit_of_measurement: "%",
  friendly_name: "Phone battery",
  icon: "mdi:cellphone",
});

// appliances
def("lawn_mower.garden", "mowing", { friendly_name: "Lawn mower", battery_level: 64 });
def("vacuum.robot", "cleaning", {
  friendly_name: "Robot vacuum",
  battery_level: 72,
  status: "Cleaning",
  fan_speed_list: ["quiet", "standard", "max"],
  fan_speed: "standard",
});
def(
  "sensor.robot_battery",
  72,
  { unit_of_measurement: "%", device_class: "battery", friendly_name: "Robot battery" },
  "battery",
  { min: 0, max: 100, decimals: 0 },
);
def(
  "sensor.robot_progress",
  68,
  { unit_of_measurement: "%", friendly_name: "Cleaning progress" },
  "flat",
  { min: 0, max: 100, decimals: 0 },
);
def("sensor.robot_current_room", "Kitchen", { friendly_name: "Current room" });
def("sensor.robot_total_cleanings", 312, { friendly_name: "Total cleanings" });
def(
  "sensor.robot_last_area",
  43.5,
  { unit_of_measurement: "m²", friendly_name: "Last cleaned area" },
  "flat",
  { decimals: 1 },
);
def(
  "sensor.robot_dustbin_remaining",
  35,
  { unit_of_measurement: "%", friendly_name: "Dustbin remaining" },
  "flat",
  { min: 0, max: 100, decimals: 0 },
);
def("sensor.washer_status", "run", {
  friendly_name: "Washing machine",
  progress: 68,
  remaining_minutes: 42,
});
def(
  "sensor.washer_remaining",
  42,
  { unit_of_measurement: "min", device_class: "duration", friendly_name: "Washer remaining" },
  "flat",
  { decimals: 0 },
);
def("sensor.dishwasher_status", "end", { friendly_name: "Dishwasher" });
// when the dishwasher is done: a timestamp, 38 minutes from when the page loaded
def("sensor.dishwasher_finishes", iso(now() + 38 * 60e3), {
  device_class: "timestamp",
  friendly_name: "Dishwasher finishes",
});
// cover art as SVG data URIs: a picture the cards can read their colour from (the same origin)
// the speakers play these songs, their cover art from Spotify's image CDN as a Spotify player
// reports it (not stored in the repo; it sends CORS headers, so a poster reads its colour); next
// and previous track step through them (hass.ts)
const spotify = (id: string) => `https://i.scdn.co/image/ab67616d00001e02${id}`;
export const SONGS = [
  {
    media_title: "So Good",
    media_artist: "Loverground",
    media_duration: 186,
    entity_picture: spotify("8d5771595b471e293efef88c"),
  },
  {
    media_title: "Summer Drop",
    media_artist: "Cordae, Anderson .Paak",
    media_duration: 194,
    entity_picture: spotify("c62b5211815dea65bfcdc2ee"),
  },
  {
    media_title: "Nevermind (Alright)",
    media_artist: "Dennis Lloyd",
    media_duration: 172,
    entity_picture: spotify("bcf853454a76ea40b846c0b4"),
  },
  {
    media_title: "Feel It",
    media_artist: "Cupidon, Milaa",
    media_duration: 201,
    entity_picture: spotify("06cb22b5fac57c75e88521e4"),
  },
  {
    media_title: "Danger Ca$h Money Anthem",
    media_artist: "Suff Daddy",
    media_duration: 158,
    entity_picture: spotify("0b64ee82fe57f8f975af2064"),
  },
  {
    media_title: "Aura",
    media_artist: "SG Lewis, J Warner",
    media_duration: 214,
    entity_picture: spotify("7a57c79de5138d173331183d"),
  },
  {
    media_title: "Who He Iz",
    media_artist: "KAYTRAMINÉ",
    media_duration: 179,
    entity_picture: spotify("d62081338362c43d9b2451ed"),
  },
];
def("media_player.living_room_speaker", "playing", {
  friendly_name: "Living room speaker",
  ...SONGS[0],
  media_position: 64,
  media_position_updated_at: iso(Date.now()),
  app_name: "Spotify",
  volume_level: 0.4,
  source_list: ["Spotify", "TV", "Radio"],
  source: "Spotify",
  sound_mode_list: ["Music", "Movie", "Night"],
  sound_mode: "Music",
});
def("media_player.bedroom_speaker", "paused", {
  friendly_name: "Bedroom speaker",
  ...SONGS[1],
  media_position: 121,
  media_position_updated_at: iso(Date.now()),
  app_name: "Spotify",
  volume_level: 0.25,
});
def("media_player.kitchen_speaker", "playing", {
  friendly_name: "Kitchen speaker",
  ...SONGS[2],
  media_position: 30,
  media_position_updated_at: iso(Date.now()),
  app_name: "Spotify",
  volume_level: 0.3,
});

// the same kinds in other states, for the poster docs that show a type's states side by side
// (each numeric one drifts within its band only)
def("media_player.office_speaker", "off", { friendly_name: "Office speaker", volume_level: 0.2 });
def("alarm_control_panel.garage", "triggered", {
  friendly_name: "Garage alarm",
  code_arm_required: false,
  code_format: null,
  supported_features: 3,
});
def("alarm_control_panel.studio", "armed_away", {
  friendly_name: "Studio alarm",
  code_arm_required: false,
  code_format: null,
  supported_features: 3,
});
def("lock.back_door", "jammed", { friendly_name: "Back door" });

// the controls that need no kind of their own: a lamp with a colour temperature and effects, a
// humidifier, a water heater, an irrigation valve, the helpers, a firmware update, a date
def("light.reading_lamp", "on", {
  friendly_name: "Reading lamp",
  brightness: 200,
  color_mode: "color_temp",
  color_temp_kelvin: 3000,
  min_color_temp_kelvin: 2200,
  max_color_temp_kelvin: 6500,
  hs_color: [32, 52],
  rgb_color: [255, 180, 107],
  supported_color_modes: ["color_temp", "hs"],
  effect_list: ["Candle", "Rainbow", "Night light"],
  effect: null,
  supported_features: 4,
});
def("humidifier.bedroom", "on", {
  friendly_name: "Bedroom humidifier",
  device_class: "humidifier",
  humidity: 45,
  current_humidity: 41,
  min_humidity: 30,
  max_humidity: 70,
  available_modes: ["normal", "eco", "sleep"],
  mode: "eco",
  supported_features: 1,
});
def("water_heater.boiler", "eco", {
  friendly_name: "Boiler",
  temperature: 50,
  current_temperature: 48,
  min_temp: 40,
  max_temp: 65,
  operation_list: ["eco", "electric", "performance", "off"],
  operation_mode: "eco",
  supported_features: 3,
});
def("valve.garden_irrigation", "closed", {
  friendly_name: "Garden irrigation",
  device_class: "water",
  current_position: 0,
  supported_features: 15,
});
def("counter.coffee_cups", 3, {
  friendly_name: "Coffee cups",
  icon: "mdi:coffee",
  initial: 0,
  step: 1,
  minimum: 0,
  maximum: 20,
});
def("timer.laundry", "idle", {
  friendly_name: "Laundry timer",
  duration: "0:45:00",
  remaining: "0:45:00",
});
// a light kept on for at most 45 minutes, 12:34 of them left; it starts again when it runs out
def(
  "timer.light_bypass",
  "active",
  {
    friendly_name: "Light bypass",
    duration: "0:45:00",
    remaining: "0:45:00",
    finishes_at: iso(now() + 754e3),
  },
  "flat",
  { loop: true },
);
def("update.router_firmware", "on", {
  friendly_name: "Router firmware",
  title: "Router firmware",
  installed_version: "1.2.0",
  latest_version: "1.3.1",
  in_progress: false,
  skipped_version: null,
  supported_features: 1,
});
// the bins go out in three days
def("date.bin_day", new Date(Date.now() + 3 * 86400e3).toISOString().slice(0, 10), {
  friendly_name: "Bin day",
  icon: "mdi:trash-can-outline",
});
def("vacuum.upstairs", "docked", { friendly_name: "Upstairs vacuum", battery_level: 100 });
def("vacuum.basement", "error", {
  friendly_name: "Basement vacuum",
  battery_level: 31,
  status: "Stuck",
});
def("lawn_mower.front_lawn", "docked", { friendly_name: "Front lawn", battery_level: 100 });
def("climate.office", "cool", {
  friendly_name: "Office AC",
  temperature: 22,
  current_temperature: 25.5,
  hvac_action: "cooling",
  hvac_modes: ["off", "cool", "auto"],
  min_temp: 16,
  max_temp: 30,
  target_temp_step: 0.5,
});
def("climate.kitchen", "heat", {
  friendly_name: "Kitchen thermostat",
  temperature: 21,
  current_temperature: 21.4,
  hvac_action: "idle",
  hvac_modes: ["off", "heat", "auto"],
  min_temp: 5,
  max_temp: 30,
  target_temp_step: 0.5,
});
def("cover.skylight", "opening", {
  friendly_name: "Skylight",
  device_class: "window",
  current_position: 30,
});
def(
  "sensor.remote_battery",
  18,
  { unit_of_measurement: "%", device_class: "battery", friendly_name: "Remote battery" },
  "battery",
  { min: 0, max: 100, decimals: 0 },
);
def(
  "sensor.smoke_detector_battery",
  6,
  { unit_of_measurement: "%", device_class: "battery", friendly_name: "Smoke detector battery" },
  "battery",
  { min: 0, max: 100, decimals: 0 },
);
def(
  "sensor.bedroom_co2",
  1480,
  { unit_of_measurement: "ppm", device_class: "carbon_dioxide", friendly_name: "Bedroom CO₂" },
  "co2",
  { noise: 15, min: 1250, max: 1900, decimals: 0 },
);
def(
  "sensor.city_aqi",
  320,
  { device_class: "aqi", friendly_name: "City air quality", icon: "mdi:air-filter" },
  "flat",
  { noise: 3, min: 305, max: 360, decimals: 0 },
);
def(
  "sensor.coast_wind_speed",
  62,
  { unit_of_measurement: "km/h", device_class: "wind_speed", friendly_name: "Coast wind" },
  "wind",
  { noise: 4, min: 52, max: 90, decimals: 1 },
);
def(
  "sensor.carport_rain_rate",
  12,
  {
    unit_of_measurement: "mm/h",
    device_class: "precipitation_intensity",
    friendly_name: "Carport rain rate",
  },
  "flat",
  { noise: 1, min: 8, max: 40, decimals: 1 },
);
def(
  "sensor.van_battery",
  8,
  { unit_of_measurement: "%", device_class: "battery", friendly_name: "Van battery" },
  "battery",
  { min: 0, max: 100, decimals: 0 },
);
def(
  "sensor.van_range",
  31,
  { unit_of_measurement: "km", device_class: "distance", friendly_name: "Van range" },
  "flat",
  { decimals: 0 },
);
def("device_tracker.van", "not_home", { friendly_name: "Van", source_type: "gps" });

// energy
def(
  "sensor.power_consumption",
  1240,
  { unit_of_measurement: "W", device_class: "power", friendly_name: "Power consumption" },
  "power",
  { noise: 60, min: 80, decimals: 0 },
);
def(
  "sensor.solar_power",
  3.4,
  { unit_of_measurement: "kW", device_class: "power", friendly_name: "Solar power" },
  "solar",
  { noise: 0.2, min: 0, decimals: 1 },
);
def(
  "sensor.energy_today",
  12.8,
  { unit_of_measurement: "kWh", device_class: "energy", friendly_name: "Energy today" },
  "flat",
  { decimals: 1 },
);
def(
  "sensor.range_hood_power",
  0,
  { unit_of_measurement: "W", device_class: "power", friendly_name: "Range hood power" },
  "power",
  { noise: 0, min: 0, decimals: 0 },
);
// water flow in L/min (a tree in a unit of its own): the main meter and three taps, adding up
// with a little left for the rest of the house
for (const [id, name, v] of [
  ["sensor.water_flow", "Water flow", 14.6],
  ["sensor.bathroom_water_flow", "Bathroom water flow", 8.2],
  ["sensor.kitchen_water_flow", "Kitchen water flow", 3.9],
  ["sensor.garden_water_flow", "Garden water flow", 0],
] as const)
  def(
    id,
    v,
    { unit_of_measurement: "L/min", device_class: "volume_flow_rate", friendly_name: name },
    "flat",
    { decimals: 1 },
  );
def(
  "sensor.grid_power",
  -960,
  {
    unit_of_measurement: "W",
    device_class: "power",
    state_class: "measurement",
    friendly_name: "Grid power",
  },
  "grid",
  { noise: 120, min: -3000, max: 4000, decimals: 0 },
);
def(
  "sensor.battery_power",
  -1200,
  {
    unit_of_measurement: "W",
    device_class: "power",
    state_class: "measurement",
    friendly_name: "Battery power",
  },
  "flat",
  { noise: 80, min: -3000, max: 3000, decimals: 0 },
);
def(
  "sensor.battery_soc",
  64,
  { unit_of_measurement: "%", device_class: "battery", friendly_name: "Battery state of charge" },
  "battery",
  { noise: 0.4, min: 0, max: 100, decimals: 0 },
);
// a plug-in battery: the panels feed the battery, the battery feeds the home
def(
  "sensor.balcony_solar_power",
  800,
  { unit_of_measurement: "W", device_class: "power", friendly_name: "Balcony solar power" },
  "flat",
  { noise: 30, min: 0, decimals: 0 },
);
def(
  "sensor.balcony_battery_power",
  -600,
  {
    unit_of_measurement: "W",
    device_class: "power",
    state_class: "measurement",
    friendly_name: "Balcony battery power",
  },
  "flat",
  { noise: 20, min: -800, max: 800, decimals: 0 },
);
// the same battery as a pair: what the panels put in and what its inverter gives out
def(
  "sensor.balcony_battery_charge_power",
  650,
  {
    unit_of_measurement: "W",
    device_class: "power",
    state_class: "measurement",
    friendly_name: "Balcony battery charge power",
  },
  "flat",
  { noise: 20, min: 0, decimals: 0 },
);
def(
  "sensor.balcony_battery_discharge_power",
  250,
  {
    unit_of_measurement: "W",
    device_class: "power",
    state_class: "measurement",
    friendly_name: "Balcony battery discharge power",
  },
  "flat",
  { noise: 15, min: 0, decimals: 0 },
);
def(
  "sensor.balcony_battery_soc",
  42,
  {
    unit_of_measurement: "%",
    device_class: "battery",
    friendly_name: "Balcony battery state of charge",
  },
  "battery",
  { noise: 0.3, min: 0, max: 100, decimals: 0 },
);
def(
  "sensor.balcony_grid_power",
  300,
  {
    unit_of_measurement: "W",
    device_class: "power",
    state_class: "measurement",
    friendly_name: "Balcony grid power",
  },
  "flat",
  { noise: 40, min: -800, max: 3000, decimals: 0 },
);
// a meter that does not net its phases: it imports on one while it exports on another
def(
  "sensor.grid_import_power",
  1200,
  {
    unit_of_measurement: "W",
    device_class: "power",
    state_class: "measurement",
    friendly_name: "Grid import power",
  },
  "flat",
  { noise: 60, min: 0, decimals: 0 },
);
def(
  "sensor.grid_export_power",
  400,
  {
    unit_of_measurement: "W",
    device_class: "power",
    state_class: "measurement",
    friendly_name: "Grid export power",
  },
  "flat",
  { noise: 30, min: 0, decimals: 0 },
);
def(
  "sensor.electricity_price",
  0.28,
  { unit_of_measurement: "€/kWh", friendly_name: "Electricity price", icon: "mdi:currency-eur" },
  "flat",
  { decimals: 2 },
);
def(
  "sensor.solar_east",
  2.1,
  { unit_of_measurement: "kW", device_class: "power", friendly_name: "Solar east" },
  "solar",
  { noise: 0.15, min: 0, decimals: 1 },
);
def(
  "sensor.solar_west",
  1.3,
  { unit_of_measurement: "kW", device_class: "power", friendly_name: "Solar west" },
  "solar",
  { noise: 0.1, min: 0, decimals: 1 },
);
def(
  "sensor.heat_pump_power",
  430,
  { unit_of_measurement: "W", device_class: "power", friendly_name: "Heat pump power" },
  "power",
  { noise: 40, min: 0, decimals: 0 },
);
def(
  "sensor.washer_power",
  290,
  { unit_of_measurement: "W", device_class: "power", friendly_name: "Washer power" },
  "power",
  { noise: 30, min: 0, decimals: 0 },
);
def(
  "sensor.dryer_power",
  0,
  { unit_of_measurement: "W", device_class: "power", friendly_name: "Dryer power" },
  "flat",
  { noise: 0, min: 0, decimals: 0 },
);
def(
  "sensor.office_power",
  170,
  { unit_of_measurement: "W", device_class: "power", friendly_name: "Office power" },
  "power",
  { noise: 15, min: 0, decimals: 0 },
);
def(
  "sensor.ev_charger_power",
  -1500,
  {
    unit_of_measurement: "W",
    device_class: "power",
    state_class: "measurement",
    friendly_name: "EV charger power",
  },
  "flat",
  { noise: 60, min: -3000, max: 7000, decimals: 0 },
);
def(
  "sensor.ev_battery",
  62,
  { unit_of_measurement: "%", device_class: "battery", friendly_name: "EV battery" },
  "battery",
  { noise: 0.3, min: 0, max: 100, decimals: 0 },
);
def(
  "sensor.ev_range",
  248,
  {
    unit_of_measurement: "km",
    device_class: "distance",
    friendly_name: "EV range",
    icon: "mdi:map-marker-distance",
  },
  "flat",
  { noise: 1, min: 0, max: 420, decimals: 0 },
);
def("binary_sensor.ev_plugged", "on", { device_class: "plug", friendly_name: "EV plugged in" });
def("binary_sensor.ev_charging", "on", {
  device_class: "battery_charging",
  friendly_name: "EV charging",
});
def("device_tracker.ev", "home", { friendly_name: "EV", source_type: "gps" });
def(
  "sensor.generator_power",
  0,
  { unit_of_measurement: "W", device_class: "power", friendly_name: "Generator power" },
  "flat",
  { noise: 0, min: 0, decimals: 0 },
);
def(
  "sensor.grid_fossil_percentage",
  38,
  { unit_of_measurement: "%", friendly_name: "Grid fossil fuel percentage", icon: "mdi:leaf" },
  "flat",
  { noise: 1, min: 0, max: 100, decimals: 0 },
);
def(
  "sensor.battery_temperature",
  27.5,
  { unit_of_measurement: "°C", device_class: "temperature", friendly_name: "Battery temperature" },
  "flat",
  { noise: 0.2, decimals: 1 },
);
def("binary_sensor.grid_outage", "off", {
  device_class: "problem",
  friendly_name: "Grid outage",
});
def(
  "sensor.dining_light_power",
  42,
  { unit_of_measurement: "W", device_class: "power", friendly_name: "Dining light power" },
  "power",
  { noise: 3, min: 0, decimals: 0 },
);
def(
  "sensor.kitchen_window_battery",
  76,
  { unit_of_measurement: "%", device_class: "battery", friendly_name: "Kitchen window battery" },
  "battery",
  { decimals: 0 },
);
def(
  "sensor.motion_hallway_battery",
  18,
  { unit_of_measurement: "%", device_class: "battery", friendly_name: "Hallway motion battery" },
  "battery",
  { decimals: 0 },
);
def(
  "sensor.switch_temperature",
  58,
  {
    unit_of_measurement: "°C",
    device_class: "temperature",
    friendly_name: "Kitchen switch temperature",
  },
  "indoor",
  { noise: 0.5, decimals: 0 },
);

// energy meters (meters.ts): lifetime totals that count on with the simulated home
for (const m of METERS)
  def(
    m.id,
    readingAt(m.id, now()).toFixed(m.unit === "MWh" ? 4 : m.unit === "Wh" ? 0 : 2),
    {
      unit_of_measurement: m.unit,
      device_class: "energy",
      state_class: "total_increasing",
      friendly_name: m.name,
      ...(m.icon ? { icon: m.icon } : {}),
    },
    "meter",
    { decimals: m.unit === "MWh" ? 4 : m.unit === "Wh" ? 0 : 2 },
  );

// scenes & scripts
for (const [id, name, icon] of [
  ["scene.movie_night", "Movie night", "mdi:movie-open"],
  ["scene.bright", "Bright", "mdi:white-balance-sunny"],
  ["scene.dimmed", "Dimmed", "mdi:lightbulb-on-50"],
  ["scene.dinner", "Dinner", "mdi:silverware-fork-knife"],
  ["scene.good_night", "Good night", "mdi:weather-night"],
])
  def(id, "2026-09-20T18:12:00+00:00", { friendly_name: name, icon });
def("script.check_windows", "off", {
  friendly_name: "Check windows",
  icon: "mdi:window-open-variant",
});
// the schedule helpers (schedules.ts): on while a block of their week runs
for (const id of Object.keys(SCHEDULE_WEEKS)) {
  const s = scheduleState(id, now());
  def(id, s.state, s.attributes);
}

// ---------- state store ----------

const states: HassEntities = {};
const t0 = now();
for (const e of Object.values(E)) {
  states[e.id] = {
    entity_id: e.id,
    state: e.state,
    attributes: { ...e.attributes },
    last_changed: iso(t0 - 5 * 60e3),
    last_updated: iso(t0 - 60e3),
    context: { id: "demo", user_id: null, parent_id: null },
  };
}

const listeners = new Set<() => void>();
const notify = () => {
  for (const fn of listeners) fn();
};

export const world: World = {
  states,
  defs: E,
  get: (id) => states[id],
  set(id, state, attributes) {
    const st = states[id];
    if (!st) return;
    const next = {
      ...st,
      state: state === undefined ? st.state : String(state),
      attributes: { ...st.attributes, ...(attributes || {}) },
      last_updated: iso(now()),
    };
    if (next.state !== st.state) next.last_changed = next.last_updated;
    states[id] = next;
    notify();
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  // history/history_during_period shape: { id: [{ s, lu }] }
  history(ids, start, end) {
    const out: HistoryResult = {};
    for (const id of ids) out[id] = series(id, start, end);
    return out;
  },
  forecast(id, type) {
    return forecast(id, type);
  },
  statistics(ids, start, end, period, types, unit) {
    return statistics(ids, start, end, period, types, unit, now());
  },
  statisticsMetadata(ids) {
    return statisticsMetadata(ids);
  },
  syncSchedules() {
    let changed = false;
    for (const id of Object.keys(SCHEDULE_WEEKS)) {
      const st = states[id],
        s = scheduleState(id, now());
      if (
        st &&
        st.state === s.state &&
        JSON.stringify(st.attributes) === JSON.stringify(s.attributes)
      )
        continue;
      const t = iso(now());
      states[id] = {
        ...st,
        state: s.state,
        attributes: s.attributes,
        last_updated: t,
        last_changed: st?.state === s.state ? st.last_changed : t,
      };
      changed = true;
    }
    if (changed) notify();
    return changed;
  },
  start() {
    if (this._timer) return;
    // a running timer that ran out is idle, or starts again; a schedule's block starts or ends
    this._timers = setInterval(() => {
      this.syncSchedules();
      for (const e of Object.values(E)) {
        const st = states[e.id];
        if (!e.id.startsWith("timer.") || st?.state !== "active") continue;
        if (Date.parse(String(st.attributes.finishes_at)) > now()) continue;
        const dur = parseHms(st.attributes.duration) ?? 0;
        if (e.loop && dur > 0)
          this.set(e.id, "active", {
            remaining: st.attributes.duration,
            finishes_at: iso(now() + dur * 1000),
          });
        else this.set(e.id, "idle", { remaining: st.attributes.duration, finishes_at: null });
      }
    }, 1000);
    this._timer = setInterval(() => {
      // drift a few numeric sensors so cards visibly update
      const r = Math.random;
      for (const e of Object.values(E)) {
        // a meter counts on
        if (e.kind === "meter") {
          states[e.id] = {
            ...states[e.id],
            state: readingAt(e.id, now()).toFixed(e.decimals ?? 2),
            last_updated: iso(now()),
            last_changed: iso(now()),
          };
          continue;
        }
        if (!e.noise || r() > 0.25) continue;
        const st = states[e.id];
        let v = Number(st.state) + (r() - 0.5) * e.noise;
        if (e.min !== undefined) v = Math.max(e.min, v);
        if (e.max !== undefined) v = Math.min(e.max, v);
        states[e.id] = {
          ...st,
          state: v.toFixed(e.decimals ?? 1),
          last_updated: iso(now()),
          last_changed: iso(now()),
        };
      }
      notify();
    }, 5000);
  },
  stop() {
    clearInterval(this._timer);
    clearInterval(this._timers);
    this._timer = undefined;
    this._timers = undefined;
  },
  forget() {
    cache.clear();
    fcCache.clear();
  },
};

// ---------- history ----------

const cache = new Map<string, HistoryPoint[]>();
function series(id: string, start: number, end: number): HistoryPoint[] {
  const e = E[id];
  if (!e) return [];
  const key = `${id}|${Math.floor(start / 600e3)}|${Math.floor(end / 600e3)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const rand = rng(hash(id));
  const step = 10 * 60e3;
  const out: HistoryPoint[] = [];
  const st = states[id];
  const hourOf = (t: number) => {
    const d = new Date(t);
    return d.getHours() + d.getMinutes() / 60;
  };
  if (e.kind === "binary" || !Number.isFinite(Number(e.state))) {
    // on/off segments on for about `duty` of the time, each on a while (it goes off at a quarter
    // per step; it comes on so often that the share holds); the last segment matches the current
    // state (a duty of 0: never on, a sensor that stays clear)
    const duty = Math.min(0.9, e.duty ?? 0.2);
    const off = 0.25,
      on = (off * duty) / (1 - duty);
    let cur = rand() < duty ? "on" : "off";
    for (let t = start; t < end; t += step) {
      if (rand() < (cur === "on" ? off : on)) cur = cur === "on" ? "off" : "on";
      out.push({ s: cur, lu: t / 1000 });
    }
    if (out.length) out[out.length - 1].s = st.state;
    cache.set(key, out);
    return out;
  }
  if (isMeter(id)) {
    for (let t = start; t < end; t += step)
      out.push({ s: readingAt(id, t).toFixed(e.decimals ?? 2), lu: t / 1000 });
    cache.set(key, out);
    return out;
  }
  const base = Number(st.state);
  const shape = shapes[e.kind] || shapes.flat; // unused for "lux", which has its own curve
  const nowH = hourOf(end);
  let walk = 0;
  for (let t = start; t < end; t += step) {
    const h = hourOf(t);
    let v: number;
    if (e.kind === "lux") {
      // log-scale daylight curve, independent of the current value
      const s = Math.max(0, Math.sin(((h - 5.5) / 14) * Math.PI));
      v = s <= 0 ? 0.4 + rand() * 0.05 : Math.pow(10, 0.5 + s * 4.6) * (0.75 + rand() * 0.5);
    } else if (e.kind === "battery") {
      v = base + ((end - t) / 86400e3) * 1.5;
    } else {
      walk = walk * 0.85 + (rand() - 0.5) * (e.noise ?? 0);
      v = base + shape(h) - shape(nowH) + walk * 3;
    }
    if (e.min !== undefined) v = Math.max(e.min, v);
    if (e.max !== undefined) v = Math.min(e.max, v);
    out.push({ s: v.toFixed(e.decimals ?? 1), lu: t / 1000 });
  }
  cache.set(key, out);
  return out;
}

// ---------- forecast ----------

const HOUR = 3600e3,
  DAY = 86400e3;
const fcCache = new Map<string, ForecastEntry[]>();
// the demo forecast of weather.home (and of a copy the tests make of it): rain this evening
// (3.6 mm from 20:00), a wet day mid-week, otherwise the temperature curve of the outdoor sensor;
// deterministic for a given hour. The twice-daily forecast is the daily one as a day period from
// 06:00 with the high and a night period from 18:00 with the low, as NWS sends them, the day's
// rain split between the two.
function forecast(id: string, type: WeatherForecastType): ForecastEntry[] | null {
  if (!id.startsWith("weather.") || !states[id]) return null;
  if (type === "twice_daily")
    return (forecast(id, "daily") ?? []).flatMap((d) => {
      const noon = Date.parse(d.datetime);
      const { templow, ...day } = d;
      if (typeof d.precipitation === "number")
        day.precipitation = Math.round(d.precipitation * 5) / 10;
      return [
        { ...day, datetime: iso(noon - 6 * HOUR), is_daytime: true },
        {
          ...day,
          datetime: iso(noon + 6 * HOUR),
          is_daytime: false,
          condition: d.condition === "sunny" ? "clear-night" : d.condition,
          temperature: templow,
        },
      ];
    });
  const t = now();
  const key = `${id}|${type}|${Math.floor(t / HOUR)}`;
  const hit = fcCache.get(key);
  if (hit) return hit;
  const base = Number(states[id].attributes.temperature);
  const nowH = new Date(t).getHours() + new Date(t).getMinutes() / 60;
  const shape = shapes.temperature;
  const out: ForecastEntry[] = [];
  if (type === "hourly") {
    const start = t - (t % HOUR);
    const evening = [0.4, 1.2, 1.4, 0.6, 0.2, 0.1]; // 20:00 … 01:00 tonight
    let eveningIdx = 0;
    for (let i = 0; i < 48; i++) {
      const ts = start + i * HOUR,
        d = new Date(ts),
        h = d.getHours();
      const firstNight = i < 24 + (24 - nowH) && (h >= 20 || (h <= 1 && i > 6));
      let precipitation = 0,
        probability = 5 + (i % 5) * 3;
      if (firstNight && eveningIdx < evening.length) {
        precipitation = evening[eveningIdx++];
        probability = 60 + Math.round(precipitation * 18);
      } else if (i >= 38 && i <= 41) {
        precipitation = 0.3;
        probability = 40;
      }
      const night = h < 6 || h >= 21;
      const condition =
        precipitation > 0
          ? "rainy"
          : night
            ? i % 5 === 0
              ? "cloudy"
              : "clear-night"
            : h >= 11 && h <= 15
              ? "sunny"
              : "partlycloudy";
      const temperature =
        base + shape(h) - shape(nowH) + Math.sin(i / 7) * 0.6 - (i > 30 ? 1.5 : 0);
      out.push({
        datetime: iso(ts),
        condition,
        temperature: Number(temperature.toFixed(1)),
        precipitation,
        precipitation_probability: probability,
        humidity: Math.round(60 + (precipitation > 0 ? 25 : 0) + Math.sin(i / 5) * 8),
        wind_speed: Number((6 + shapes.wind(h) + (precipitation > 0 ? 6 : 0)).toFixed(1)),
        wind_bearing: 225,
        cloud_coverage: condition === "sunny" ? 10 : condition === "cloudy" ? 90 : 45,
      });
    }
  } else {
    const midnight = new Date(new Date(t).toDateString()).getTime();
    const dHi = [0, 2, -3, -5, -1, 3, 4, 2, 0, 1],
      rain = [3.6, 0, 8.2, 12.5, 1.1, 0, 0, 0.5, 0, 2.4],
      prob = [85, 10, 90, 95, 40, 5, 5, 20, 10, 55],
      cond = [
        "partlycloudy",
        "sunny",
        "rainy",
        "pouring",
        "partlycloudy",
        "sunny",
        "sunny",
        "partlycloudy",
        "cloudy",
        "rainy",
      ];
    for (let i = 0; i < 10; i++) {
      const hi = Math.max(base + 1.5, 18 + dHi[i]),
        lo = hi - 8 - (i % 3);
      out.push({
        datetime: iso(midnight + i * DAY + 12 * HOUR),
        condition: cond[i],
        temperature: Number(hi.toFixed(1)),
        templow: Number(lo.toFixed(1)),
        precipitation: rain[i],
        precipitation_probability: prob[i],
        humidity: 55 + Math.round(prob[i] / 4),
        wind_speed: Number((8 + (i % 4) * 3).toFixed(1)),
        wind_bearing: 200 + i * 10,
      });
    }
  }
  fcCache.set(key, out);
  return out;
}
