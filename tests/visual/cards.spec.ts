import { test, expect, mount } from "../e2e/util.ts";
import { shoot, THEMES } from "./shoot.ts";

// All snapshots: frozen clock (21 June 2026, 12:00 Europe/Berlin), 400 px section column, light and dark.
// One test per case draws both themes, on one page per worker: the harness loads once and every
// case is mounted into it again (mount resets the theme, skin, width and the harness's records).
// The poster card's docs examples are cases of their own (posters.spec.ts).
const EC = "custom:entity-card-pro",
  EGC = "custom:entity-group-card-pro",
  ESC = "custom:entity-sections-card-pro";
const rules = [
  { below: 16, color: "blue", icon: "mdi:snowflake", label: "Cold" },
  { below: 24, color: "green", icon: "mdi:thermometer", label: "Comfortable" },
  { above: 24, color: "orange", icon: "mdi:sun-thermometer", label: "Warm", tint_card: true },
];

const windRules = [
  { below: 5, color: "blue-grey", label: "Calm" },
  { below: 20, color: "teal", label: "Light breeze" },
  { below: 35, color: "amber", label: "Fresh" },
  { above: 35, color: "red", label: "Storm", tint_card: true },
];

const rainRules = [
  { below: 0.1, color: "blue-grey", label: "Dry" },
  { below: 2.5, color: "light-blue", label: "Light rain" },
  { below: 7.6, color: "blue", label: "Moderate rain" },
  { above: 7.6, color: "indigo", label: "Heavy rain", tint_card: true },
];

const PC = "custom:poster-card-pro";

const KITCHEN_ON = [{ condition: "state", entity: "light.kitchen", state: "on" }];

const PF = "custom:power-flow-card-pro";
const PF_SRC = [
  { type: "solar", entity: "sensor.solar_power" },
  { type: "battery", power: "sensor.battery_power", soc: "sensor.battery_soc" },
  {
    type: "grid",
    power: "sensor.grid_power",
    price: "sensor.electricity_price",
    offline: "binary_sensor.grid_outage",
    fossil: "sensor.grid_fossil_percentage",
  },
];
const PF_TWO_WAY = {
  type: PF,
  sources: [
    { type: "solar", entity: "sensor.solar_power", name: "Roof" },
    { type: "solar", entity: "sensor.balcony_solar_power", name: "Balcony" },
    { type: "battery", power: "sensor.battery_power", soc: "sensor.battery_soc" },
    {
      type: "battery",
      charge: "sensor.balcony_battery_charge_power",
      discharge: "sensor.balcony_battery_discharge_power",
      soc: "sensor.balcony_battery_soc",
      charge_from: "sensor.balcony_solar_power",
    },
    {
      type: "grid",
      import: "sensor.grid_import_power",
      export: "sensor.grid_export_power",
      both_ways: true,
    },
  ],
};
const PF_CONS = [
  {
    entity: "sensor.heat_pump_power",
    name: "Heat pump",
    icon: "mdi:heat-pump",
    secondary: "floor heating",
  },
  { entity: "sensor.ev_charger_power", name: "EV", icon: "mdi:car-electric" },
  { entity: "sensor.washer_power", name: "Washer", icon: "mdi:washing-machine" },
  { entity: "sensor.office_power", name: "Office", icon: "mdi:monitor" },
];

const HC = "custom:heading-card-pro";
const SC = "custom:schedule-card-pro";
const SC_HEATING = {
  type: SC,
  entity: "schedule.heating",
  color: "deep-orange",
  data: [{ key: "temperature", unit: "°C", step: 0.5 }],
};
const TG = "custom:tile-group-card-pro";
const EF = "custom:energy-flow-card-pro";
// the demo world's meters (meters.ts): their statistics follow the frozen clock
const EF_SRC = [
  { type: "solar", entity: "sensor.solar_energy" },
  {
    type: "battery",
    charge: "sensor.battery_charge_energy",
    discharge: "sensor.battery_discharge_energy",
    soc: "sensor.battery_soc",
  },
  { type: "grid", import: "sensor.grid_import_energy", export: "sensor.grid_export_energy" },
];
const EF_CONS = [
  { entity: "sensor.heat_pump_energy", name: "Heat pump", icon: "mdi:heat-pump" },
  { entity: "sensor.ev_charger_energy", name: "EV", icon: "mdi:car-electric" },
  { entity: "sensor.washer_energy", name: "Washer", icon: "mdi:washing-machine" },
  { entity: "sensor.office_energy", name: "Office", icon: "mdi:monitor" },
];

const MIN_WIDTH = {
  type: "custom:layout-card-pro",
  min_column_width: 180,
  cards: [
    {
      type: "custom:tile-card-pro",
      entity: "sensor.outdoor_temperature",
      visual: "sparkline",
      view_layout: { span: "full" },
    },
    ...["living_room", "desk_lamp", "kitchen", "dining_table", "office"].map((l) => ({
      type: "custom:tile-card-pro",
      entity: `light.${l}`,
    })),
  ],
};
const CASES = {
  "ec-visuals": [
    {
      type: EC,
      entity: "sensor.office_temperature",
      name: "Icon",
      decimals: 1,
      rules,
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "sensor.robot_battery",
      name: "Ring",
      visual: "ring",
      rules: [
        { below: 20, color: "red" },
        { above: 20, color: "green" },
      ],
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "sensor.power_consumption",
      name: "Gauge",
      visual: "gauge",
      min: 0,
      max: 3000,
      decimals: 0,
      rules: [
        { below: 500, color: "green" },
        { below: 1500, color: "amber" },
        { above: 1500, color: "red" },
      ],
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "sensor.bathroom_humidity",
      name: "Bar",
      visual: "bar",
      decimals: 0,
      rules: [
        { below: 60, color: "green", label: "OK" },
        { above: 60, color: "amber", label: "Humid" },
      ],
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "sensor.dew_point",
      name: "Sparkline",
      visual: "sparkline",
      hours_to_show: 12,
      decimals: 1,
      color: "purple",
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "sensor.wind_gust",
      name: "Columns",
      visual: "columns",
      hours_to_show: 12,
      bucket_minutes: 30,
      decimals: 1,
      color: "teal",
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "person.malte",
      name: "Badge",
      visual: "badge",
      rules: [
        { state: "home", color: "green", label: "Home" },
        { state: "not_home", color: "grey", label: "Away" },
      ],
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "binary_sensor.rain",
      name: "Strip",
      visual: "strip",
      hours_to_show: 24,
      bucket_minutes: 30,
      rules: [
        { state: "on", color: "blue", label: "Rain" },
        { state: "off", color: "grey", label: "No rain" },
      ],
      grid_options: { columns: 6 },
    },
  ],
  "ec-tile-toggle": {
    type: EC,
    entity: "light.living_room",
    toggle: true,
    rules: [
      { state: "on", color: "amber", label: "On" },
      { state: "off", color: "grey", label: "Off" },
    ],
  },
  // fixed rows: the icon and name keep the top left, the gauge centres in the room below
  "ec-gauge-tall": [
    {
      type: EC,
      entity: "sensor.bathroom_humidity",
      decimals: 0,
      visual: "gauge",
      rules: [
        { below: 60, color: "green", label: "OK" },
        { below: 70, color: "amber", label: "Humid" },
        { above: 70, color: "red", label: "Ventilate" },
      ],
      grid_options: { columns: 6, rows: 4 },
    },
    {
      type: EC,
      entity: "sensor.power_consumption",
      visual: "gauge",
      min: 0,
      max: 3000,
      decimals: 0,
      grid_options: { columns: 12, rows: 4 },
    },
  ],
  "egc-list": {
    type: EGC,
    layout: "list",
    title: "Living room",
    icon: "mdi:sofa",
    entities: [
      {
        entity: "light.living_room",
        toggle: true,
        rules: [
          { state: "on", color: "amber", label: "On" },
          { state: "off", color: "grey", label: "Off" },
        ],
      },
      { entity: "sensor.living_room_temperature", name: "Temperature", decimals: 1, rules },
      {
        entity: "sensor.living_room_co2",
        name: "CO₂",
        visual: "strip",
        rules: [
          { below: 800, color: "green" },
          { below: 1200, color: "amber" },
          { above: 1200, color: "red" },
        ],
      },
      {
        entity: "cover.living_room_blinds",
        name: "Blinds",
        attribute: "current_position",
        unit: "%",
        visual: "bar",
        icon: "mdi:window-shutter",
      },
      {
        entity: "media_player.living_room_speaker",
        name: "Music",
        visual: "badge",
        rules: [{ state: "playing", color: "green", icon: "mdi:play-circle", label: "Playing" }],
      },
    ],
  },
  "egc-grid": {
    type: EGC,
    layout: "grid",
    title: "Air quality",
    icon: "mdi:air-filter",
    columns: 2,
    entities: [
      {
        entity: "sensor.living_room_co2",
        name: "Living room",
        visual: "gauge",
        min: 400,
        max: 2000,
        rules: [
          { below: 800, color: "green" },
          { below: 1200, color: "amber" },
          { above: 1200, color: "red" },
        ],
      },
      {
        entity: "sensor.office_co2",
        name: "Office",
        visual: "gauge",
        min: 400,
        max: 2000,
        rules: [
          { below: 800, color: "green" },
          { below: 1200, color: "amber" },
          { above: 1200, color: "red" },
        ],
      },
      {
        entity: "sensor.bathroom_humidity",
        name: "Bathroom",
        visual: "ring",
        rules: [
          { below: 60, color: "green" },
          { above: 60, color: "red" },
        ],
      },
      { entity: "sensor.solar_power", name: "Solar", visual: "columns" },
    ],
  },
  "egc-hero": {
    type: EGC,
    layout: "hero",
    title: "Weather station",
    icon: "mdi:weather-partly-cloudy",
    hours_to_show: 24,
    entities: [
      {
        entity: "sensor.outdoor_temperature",
        name: "Temperature",
        visual: "sparkline",
        decimals: 1,
        rules: [
          { below: 16, color: "blue", label: "Cool" },
          { below: 26, color: "green", label: "Pleasant" },
          { above: 26, color: "orange", label: "Hot", tint_card: true },
        ],
      },
      { entity: "sensor.outdoor_humidity", name: "Humidity", visual: "badge" },
      { entity: "sensor.wind_speed", name: "Wind", visual: "badge" },
      { entity: "sensor.pressure", name: "Pressure", visual: "badge", decimals: 0 },
      {
        entity: "sensor.uv_index",
        name: "UV index",
        visual: "bar",
        min: 0,
        max: 11,
        rules: [
          { below: 3, color: "green", label: "Low" },
          { below: 6, color: "amber", label: "Moderate" },
          { above: 6, color: "red", label: "High" },
        ],
      },
    ],
  },
  "esc-room-card": {
    type: ESC,
    title: "Living room",
    icon: "mdi:sofa",
    header_entities: [
      {
        entity: "sensor.living_room_temperature",
        decimals: 1,
        rules: [
          { below: 19, color: "blue" },
          { below: 25, color: "green" },
          { above: 25, color: "orange" },
        ],
      },
      { entity: "sensor.living_room_humidity", decimals: 0, show_icon: false },
    ],
    sections: [
      {
        layout: "row",
        align: "space-between",
        entities: [
          { entity: "light.living_room", name: "Light" },
          { entity: "light.dining_table", name: "Dining" },
          {
            entity: "cover.living_room_blinds",
            name: "Blinds",
            rules: [
              { state: "open", color: "green", icon: "mdi:window-shutter-open", label: "Open" },
              { state: "closed", color: "grey", icon: "mdi:window-shutter", label: "Closed" },
            ],
          },
          { entity: "media_player.living_room_speaker", name: "Music", icon: "mdi:speaker" },
          { entity: "vacuum.robot", name: "Robot" },
        ],
      },
      {
        layout: "row",
        show_name: false,
        align: "end",
        entities: ["switch.coffee_machine", "switch.garden_pump"],
      },
    ],
  },
  "esc-device-card": {
    type: ESC,
    title: "Robot vacuum",
    icon: "mdi:robot-vacuum",
    sections: [
      {
        layout: "table",
        entities: [
          { entity: "vacuum.robot", name: "Status", attribute: "status" },
          { entity: "sensor.robot_battery", name: "Battery" },
          { entity: "sensor.robot_current_room", name: "Room" },
          { entity: "sensor.robot_last_area", name: "Last area" },
          { entity: "sensor.robot_total_cleanings", name: "Cleanings" },
        ],
      },
      {
        layout: "row",
        divider: true,
        show_name: false,
        align: "space-between",
        entities: [
          {
            entity: "sensor.robot_battery",
            rules: [
              { below: 20, color: "red", icon: "mdi:battery-alert" },
              { above: 20, color: "green", icon: "mdi:battery" },
            ],
          },
          { entity: "sensor.robot_dustbin_remaining", icon: "mdi:delete-outline" },
          {
            entity: "vacuum.robot",
            icon: "mdi:play",
            tap_action: {
              action: "perform-action",
              perform_action: "vacuum.start",
              target: { entity_id: "vacuum.robot" },
            },
          },
          {
            entity: "vacuum.robot",
            icon: "mdi:home",
            tap_action: {
              action: "perform-action",
              perform_action: "vacuum.return_to_base",
              target: { entity_id: "vacuum.robot" },
            },
          },
        ],
      },
    ],
  },
  // rule labels stand in for the value of row, table and header items (no badge needed)
  "esc-rule-labels": {
    type: ESC,
    title: "Windows",
    icon: "mdi:window-closed-variant",
    header_entities: [
      {
        entity: "binary_sensor.door_front",
        rules: [
          { state: "on", color: "red", label: "Open" },
          { state: "off", color: "green", label: "Locked up" },
        ],
      },
    ],
    sections: [
      {
        layout: "row",
        align: "space-between",
        entities: [
          {
            entity: "binary_sensor.window_kitchen",
            name: "Kitchen",
            rules: [
              { state: "on", color: "red", icon: "mdi:window-open-variant", label: "Open" },
              { state: "off", color: "green", icon: "mdi:window-closed-variant", label: "Closed" },
            ],
          },
          {
            entity: "binary_sensor.window_bedroom",
            name: "Bedroom",
            rules: [
              { state: "on", color: "red", icon: "mdi:window-open-variant", label: "Open" },
              { state: "off", color: "green", icon: "mdi:window-closed-variant", label: "Closed" },
            ],
          },
          { entity: "binary_sensor.window_office", name: "Office" },
          { entity: "binary_sensor.window_bathroom", name: "Bath", visual: "badge" },
        ],
      },
      {
        layout: "table",
        divider: true,
        entities: [
          {
            entity: "sensor.living_room_humidity",
            name: "Humidity",
            decimals: 0,
            rules: [
              { below: 60, color: "green", label: "Dry enough" },
              { above: 60, color: "amber", label: "Humid" },
            ],
          },
          { entity: "sensor.living_room_temperature", name: "Temperature", decimals: 1 },
        ],
      },
    ],
    grid_options: { columns: 6 },
  },
  "egc-row-column": [
    {
      type: EGC,
      layout: "row",
      title: "Climate",
      icon: "mdi:home-thermometer",
      show_name: false,
      show_value: true,
      entities: [
        { entity: "sensor.kitchen_temperature", decimals: 1 },
        { entity: "sensor.kitchen_humidity", decimals: 0 },
      ],
      grid_options: { columns: 6 },
    },
    {
      type: EGC,
      layout: "column",
      title: "Bedroom",
      icon: "mdi:bed",
      show_name: false,
      entities: [
        { entity: "light.bedroom", tap_action: { action: "toggle" } },
        { entity: "cover.bedroom_blinds", icon: "mdi:window-shutter" },
        { entity: "climate.bedroom", icon: "mdi:thermostat" },
      ],
      grid_options: { columns: 6 },
    },
  ],
  "ec-tinted": [
    {
      type: EC,
      entity: "sensor.switch_temperature",
      name: "Kitchen switch",
      visual: "ring",
      min: 20,
      max: 90,
      decimals: 0,
      rules: [
        { below: 50, color: "green", label: "Normal" },
        {
          above: 50,
          color: "amber",
          icon: "mdi:thermometer-alert",
          label: "Warm",
          tint_card: true,
        },
      ],
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "sensor.motion_hallway_battery",
      name: "Hallway motion",
      visual: "bar",
      decimals: 0,
      rules: [
        { below: 20, color: "red", icon: "mdi:battery-alert", label: "Empty", tint_card: true },
        { above: 20, color: "green" },
      ],
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "sensor.does_not_exist",
      name: "Missing entity",
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "sensor.energy_today",
      name: "Long name that will be truncated with an ellipsis",
      suffix: " today",
      grid_options: { columns: 6 },
    },
  ],
  "mtc-overlay": {
    type: "custom:multi-trend-card-pro",
    title: "Temperature & dew point",
    icon: "mdi:thermometer",
    hours: 12,
    entities: [
      { entity: "sensor.outdoor_temperature", name: "Temperature", color: "red" },
      { entity: "sensor.dew_point", name: "Dew point", color: "blue" },
    ],
  },
  "mtc-lanes-axes": {
    type: "custom:multi-trend-card-pro",
    title: "Wind & pressure",
    icon: "mdi:weather-windy",
    color: "teal",
    hours: 24,
    x_axis: true,
    y_axis: true,
    entities: [
      { entity: "sensor.wind_speed", name: "Speed", color: "teal" },
      { entity: "sensor.pressure", name: "Pressure", color: "purple" },
    ],
  },
  "wc-tile": [
    { type: "custom:weather-card-pro", entity: "weather.home", grid_options: { columns: 6 } },
    {
      type: "custom:weather-card-pro",
      entity: "weather.home",
      name: "Garden",
      rules: [{ state: "partlycloudy", color: "amber", status: "Some sun", tint_card: true }],
      grid_options: { columns: 6 },
    },
  ],
  "wc-hero-rows": {
    type: "custom:weather-card-pro",
    entity: "weather.home",
    title: "Home",
    temperature_rules: [
      { below: 12, color: "blue", status: "Cool" },
      { below: 20, color: "green", status: "Mild" },
      { above: 20, color: "amber", status: "Warm" },
    ],
    sections: [
      { type: "hero" },
      {
        type: "row",
        entities: [
          "humidity",
          "wind_speed",
          { entity: "sensor.uv_index", name: "UV", visual: "ring", min: 0, max: 11 },
        ],
      },
      { type: "table", title: "More", entities: ["pressure", "dew_point", "visibility"] },
      { type: "grid", entities: ["humidity", "wind_speed"] },
    ],
  },
  "wc-trend": {
    type: "custom:weather-card-pro",
    entity: "weather.home",
    sections: [
      { type: "hero", name: "Garden" },
      {
        type: "trend",
        mode: "hourly",
        hours: 12,
        show: ["temperature", "precipitation", { quantity: "wind", name: "Breeze", color: "teal" }],
        y_axis: true,
      },
      { type: "trend", mode: "daily", days: 7, show: ["temperature", "precipitation"] },
      {
        type: "trend",
        mode: "hourly",
        hours: 6,
        show: ["temperature"],
        title: "Soon",
        temperature_rules: [{ above: 0, color: "red" }],
      },
    ],
  },
  "wc-trend-twice-daily": {
    type: "custom:weather-card-pro",
    entity: "weather.home",
    temperature_rules: [
      { below: 12, color: "blue", status: "Cool" },
      { above: 12, color: "amber", status: "Warm" },
    ],
    sections: [
      {
        type: "trend",
        mode: "twice_daily",
        days: 7,
        show: ["temperature", "probability"],
        layout: "lanes",
        y_axis: true,
      },
    ],
  },
  "wc-forecast": {
    type: "custom:weather-card-pro",
    entity: "weather.home",
    temperature_rules: [
      { below: 12, color: "blue", status: "Cool" },
      { below: 20, color: "green", status: "Mild" },
      { above: 20, color: "amber", status: "Warm" },
    ],
    sections: [
      {
        type: "forecast",
        mode: "daily",
        days: 7,
        show: ["probability", "precipitation"],
        rules: [{ state: "rainy", color: "blue", icon: "mdi:umbrella" }],
      },
      { type: "forecast", mode: "daily", layout: "horizontal", days: 6 },
      { type: "forecast", mode: "hourly", layout: "horizontal", hours: 6 },
      { type: "forecast", mode: "hourly", hours: 4, title: "Soon" },
    ],
  },
  "wc-icons": {
    type: "custom:weather-card-pro",
    entity: "weather.home",
    sections: [
      { type: "hero", icon_size: 72 },
      { type: "forecast", mode: "daily", days: 5, icon_size: 32 },
      {
        type: "forecast",
        mode: "hourly",
        layout: "horizontal",
        hours: 6,
        icon_size: 36,
        icons: { sunny: "mdi:white-balance-sunny", partlycloudy: "mdi:weather-partly-cloudy" },
      },
    ],
  },
  "wic-tile": [
    {
      type: "custom:wind-card-pro",
      entity: "sensor.wind_speed",
      direction: "sensor.wind_direction",
      gust: "sensor.wind_gust",
      rules: windRules,
      grid_options: { columns: 6 },
    },
    {
      type: "custom:wind-card-pro",
      entity: "weather.home",
      title: "Wind",
      lead: "arrow",
      flow: { style: "lines" },
      grid_options: { columns: 6 },
    },
    {
      type: "custom:wind-card-pro",
      entity: "sensor.wind_speed",
      direction: "sensor.wind_direction",
      gust: "sensor.wind_gust",
      visual: "flow",
      rules: windRules,
    },
  ],
  "wic-flow": [
    {
      type: "custom:wind-card-pro",
      entity: "sensor.wind_speed",
      direction: "sensor.wind_direction",
      gust: "sensor.wind_gust",
      visual: "flow",
      rules: windRules,
      grid_options: { columns: 6 },
    },
    {
      type: "custom:wind-card-pro",
      entity: "sensor.wind_speed",
      direction: "sensor.wind_direction",
      gust: "sensor.wind_gust",
      visual: "flow",
      flow: { style: "lines" },
      rules: windRules,
      grid_options: { columns: 6 },
    },
    {
      type: "custom:wind-card-pro",
      entity: "sensor.wind_speed",
      direction: "sensor.wind_direction",
      gust: "sensor.wind_gust",
      visual: "flow",
      flow: { style: "swoosh" },
      rules: windRules,
      grid_options: { columns: 6 },
    },
    {
      type: "custom:wind-card-pro",
      entity: "sensor.wind_gust",
      direction: "sensor.wind_direction",
      visual: "flow",
      flow: { style: "vectors" },
      rules: [{ above: 0, color: "red", label: "Storm", tint_card: true }],
      grid_options: { columns: 6 },
    },
  ],
  "wic-hero": {
    type: "custom:wind-card-pro",
    entity: "sensor.wind_speed",
    direction: "sensor.wind_direction",
    gust: "sensor.wind_gust",
    title: "Wind",
    header_entities: [{ entity: "sensor.wind_gust", icon: "mdi:weather-windy", color: "orange" }],
    layout: "hero",
    flow: { style: "swoosh", height: 140, density: "dense" },
    rules: windRules,
  },
  "rc-tile": [
    {
      type: "custom:rain-card-pro",
      entity: "sensor.rain_rate_roof",
      today: "sensor.rain_today",
      rules: rainRules,
      grid_options: { columns: 6 },
    },
    {
      type: "custom:rain-card-pro",
      entity: "sensor.rain_rate_roof",
      today: "sensor.rain_today",
      title: "Rain",
      lead: "icon",
      flow: { style: "ripples" },
      grid_options: { columns: 6 },
    },
    {
      type: "custom:rain-card-pro",
      entity: "sensor.rain_rate_roof",
      today: "sensor.rain_today",
      wind: "sensor.wind_speed",
      direction: "sensor.wind_direction",
      visual: "flow",
      rules: rainRules,
    },
  ],
  "rc-flow": [
    {
      type: "custom:rain-card-pro",
      entity: "sensor.rain_rate_roof",
      today: "sensor.rain_today",
      wind: "sensor.wind_speed",
      direction: "sensor.wind_direction",
      visual: "flow",
      rules: rainRules,
      grid_options: { columns: 6 },
    },
    {
      type: "custom:rain-card-pro",
      entity: "sensor.rain_rate_roof",
      today: "sensor.rain_today",
      visual: "flow",
      flow: { style: "ripples" },
      rules: rainRules,
      grid_options: { columns: 6 },
    },
    {
      type: "custom:rain-card-pro",
      entity: "sensor.rain_rate_roof",
      today: "sensor.rain_today",
      visual: "flow",
      flow: { style: "fill" },
      rules: rainRules,
      grid_options: { columns: 6 },
    },
    {
      type: "custom:rain-card-pro",
      entity: "sensor.rain_rate",
      today: "sensor.rain_today",
      visual: "flow",
      rules: rainRules,
      grid_options: { columns: 6 },
    },
  ],
  "rc-hero": {
    type: "custom:rain-card-pro",
    entity: "sensor.rain_rate_roof",
    today: "sensor.rain_today",
    wind: "sensor.wind_speed",
    direction: "sensor.wind_direction",
    title: "Rain",
    header_entities: [{ entity: "sensor.rain_today", icon: "mdi:cup-water", color: "blue" }],
    layout: "hero",
    flow: { style: "fill", height: 140 },
    rules: rainRules,
  },
  "wc-everything": {
    type: "custom:weather-card-pro",
    entity: "weather.home",
    title: "Home",
    header_entities: [
      {
        entity: "sun.sun",
        attribute: "elevation",
        icon: "mdi:weather-sunset-down",
        color: "amber",
      },
    ],
    secondary: "feels like {{ state_attr('weather.home', 'apparent_temperature') }}°",
    rules: [{ state: "lightning-rainy", color: "red", status: "Storm warning", tint_card: true }],
    temperature_rules: [
      { below: 5, color: "blue", status: "Cold" },
      { below: 12, color: "cyan", status: "Cool" },
      { below: 20, color: "green", status: "Mild" },
      { above: 20, color: "amber", status: "Warm" },
    ],
    sections: [
      { type: "hero" },
      {
        type: "list",
        entities: [
          "humidity",
          "wind_speed",
          "pressure",
          {
            entity: "sensor.uv_index",
            name: "UV index",
            rules: [{ below: 3, color: "green", label: "Low" }],
          },
        ],
      },
      {
        type: "trend",
        mode: "hourly",
        hours: 12,
        show: ["temperature", "precipitation", "probability", "wind"],
      },
      { type: "forecast", mode: "daily", days: 7 },
      {
        type: "row",
        title: "Garden station",
        entities: [
          { entity: "sensor.outdoor_temperature", visual: "ring", min: -10, max: 40 },
          { entity: "sensor.outdoor_humidity", visual: "ring" },
        ],
      },
    ],
  },
  "spc-default": {
    type: "custom:sun-path-card-pro",
    title: "Sun today",
    labels: {
      sunrise: "Sunrise",
      sunset: "Sunset",
      dawn: "Dawn",
      noon: "Solar noon",
      dusk: "Dusk",
    },
  },
  "spc-custom": {
    type: "custom:sun-path-card-pro",
    show_dawn_dusk: false,
    day_color: "orange",
    night_color: "deep-purple",
    sun_color: "yellow",
    labels: { sunrise: "Rise", sunset: "Set" },
  },
  "saz-dial": {
    type: "custom:sun-azimuth-card-pro",
    view: "dial",
    title: "Sun",
    icon: "mdi:sun-compass",
    house: { front: 20 },
    show_sun_times: true,
    show_sides: true,
  },
  "saz-3d": {
    type: "custom:sun-azimuth-card-pro",
    title: "Sun",
    view: "3d",
    house: { front: 20, sides: { front: "Street", back: "Garden", left: false } },
    camera: 150,
    camera_slider: true,
    show_sun_times: true,
    show_sides: true,
  },
  "saz-less": [
    {
      type: "custom:sun-azimuth-card-pro",
      view: "3d",
      house: { roof: "hip" },
      show_summary: false,
      grid_options: { columns: 6, rows: 4 },
    },
    {
      type: "custom:sun-azimuth-card-pro",
      view: "dial",
      house: { roof: "gable_front" },
      show_summary: false,
      grid_options: { columns: 6, rows: 4 },
    },
  ],
  "ilc-arc": {
    type: "custom:illuminance-card-pro",
    entity: "sensor.illuminance",
    mode: "arc",
    name: "Outdoor light",
    zones: {
      night: { label: "Night" },
      twilight: { label: "Twilight" },
      overcast: { label: "Overcast" },
      day: { label: "Day" },
      sun: { label: "Sun" },
    },
  },
  "ilc-trend": {
    type: "custom:illuminance-card-pro",
    entity: "sensor.illuminance",
    mode: "trend",
    name: "Outdoor light",
    zones: {
      night: { label: "Night" },
      twilight: { label: "Twilight" },
      overcast: { label: "Overcast" },
      day: { label: "Day" },
      sun: { label: "Sun" },
    },
  },
  "ilc-band": {
    type: "custom:illuminance-card-pro",
    entity: "sensor.illuminance",
    mode: "band",
    name: "Outdoor light",
    hours_to_show: 24,
    bucket_minutes: 30,
    zones: {
      night: { label: "Night" },
      twilight: { label: "Twilight" },
      overcast: { label: "Overcast" },
      day: { label: "Day" },
      sun: { label: "Sun" },
    },
  },
  // power flow card: the demo noon (solar covers the home, charges the battery, exports the rest)
  "pf-compact": {
    type: PF,
    home: "sensor.power_consumption",
    expensive_above: 0.35,
    sources: PF_SRC,
  },
  "pf-consumers": {
    type: PF,
    title: "Energy",
    icon: "mdi:lightning-bolt",
    home: "sensor.power_consumption",
    sources: PF_SRC,
    consumers: PF_CONS,
  },
  // the controls: every kind in a tile, then every layout slot
  "ec-controls": [
    {
      type: EC,
      entity: "light.kitchen",
      control: "toggle",
      rules: [
        { state: "on", label: "On" },
        { state: "off", label: "Off" },
      ],
      grid_options: { columns: 6 },
    },
    { type: EC, entity: "light.living_room", control: "slider", grid_options: { columns: 6 } },
    { type: EC, entity: "climate.living_room", control: "stepper", grid_options: { columns: 6 } },
    {
      type: EC,
      entity: "climate.living_room",
      attribute: "hvac_mode",
      control: "segments",
      grid_options: { columns: 6 },
    },
    { type: EC, entity: "cover.office_blinds", control: "buttons", grid_options: { columns: 6 } },
    { type: EC, entity: "script.check_windows", control: "button", grid_options: { columns: 6 } },
    {
      type: EC,
      entity: "input_select.house_mode",
      control: "select",
      grid_options: { columns: 6 },
    },
    { type: EC, entity: "lock.front_door", control: "hold", grid_options: { columns: 6 } },
    {
      type: EC,
      entity: "light.desk_lamp",
      control: "toggle",
      control_position: "lead",
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "switch.shed_heater",
      control: "toggle",
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "cover.garage_door",
      control: "buttons",
      control_confirm: true,
      grid_options: { columns: 6 },
    },
    {
      type: EC,
      entity: "climate.living_room",
      attribute: "current_temperature",
      control: "segments",
      grid_options: { columns: 6 },
    },
  ],
  // every control greyed out while its entity is unavailable, small in a table
  // narrow: tiles a third of a section wide and a list at half width; a control that does not fit
  // beside the name wraps under it instead of spilling past the card
  "ec-controls-narrow": [
    ...[
      { entity: "light.living_room", name: "Living room ceiling light", control: "toggle" },
      { entity: "climate.living_room", control: "stepper" },
      { entity: "climate.living_room", attribute: "hvac_mode", control: "segments" },
      { entity: "cover.office_blinds", control: "buttons" },
      { entity: "input_select.house_mode", control: "select" },
      { entity: "media_player.kitchen_speaker", control: "slider", control_position: "end" },
      { entity: "lock.front_door", control: "hold" },
      { entity: "script.check_windows", control: "button" },
      { entity: "fan.living_room", control: "segments" },
    ].map((e) => ({ type: EC, ...e, grid_options: { columns: 4 } })),
    {
      type: EGC,
      title: "Half width",
      grid_options: { columns: 6 },
      entities: [
        { entity: "light.living_room", control: "auto" },
        { entity: "cover.living_room_blinds", control: "auto" },
        { entity: "climate.living_room", control: "auto" },
        { entity: "media_player.living_room_speaker", control: "auto" },
      ],
    },
    {
      type: EGC,
      title: "Column",
      layout: "column",
      grid_options: { columns: 6 },
      entities: [
        { entity: "light.office", control: "toggle" },
        { entity: "cover.office_blinds", name: "Blinds", control: "auto" },
        { entity: "climate.living_room", control: "stepper" },
      ],
    },
  ],
  // custom buttons: round and chips in their own colours, on the line and under it, a row
  // without an entity, a switched light filled while on, and a confirmed group of holds
  "egc-controls-custom-buttons": [
    {
      type: EGC,
      title: "Living room",
      entities: [
        {
          name: "Scenes",
          icon: "mdi:palette",
          control: "buttons",
          control_options: [
            { entity: "scene.bright", color: "amber" },
            { entity: "scene.dinner", color: "orange" },
            { entity: "scene.movie_night", color: "deep-purple" },
            { entity: "scene.good_night", color: "indigo" },
          ],
        },
        {
          entity: "light.living_room",
          name: "Lights",
          control: "buttons",
          control_options: [
            { entity: "light.living_room", label: "Ceiling", color: "amber" },
            { entity: "light.kitchen", label: "Kitchen", color: "orange" },
          ],
        },
        {
          name: "Routines",
          icon: "mdi:script-text-outline",
          control_position: "block",
          control: "buttons",
          control_options: [
            { entity: "script.check_windows", label: "Windows", color: "teal" },
            { entity: "scene.dimmed", label: "Dimmed", color: "deep-orange" },
            { icon: "mdi:cog", label: "Settings", action: { action: "navigate" } },
          ],
        },
      ],
    },
    {
      type: EGC,
      title: "Confirm",
      layout: "table",
      entities: [
        {
          name: "Garage",
          control_confirm: true,
          control: "buttons",
          control_options: [
            { entity: "cover.garage_door", icon: "mdi:garage-open", color: "orange" },
            { entity: "lock.front_door", label: "Front door", color: "red" },
            { entity: "light.living_room", label: "Ceiling", color: "amber" },
          ],
        },
      ],
    },
  ],
  // header badges carry their icon; with nothing to say they are the icon in a circle
  "egc-header-badges": [
    {
      type: EGC,
      title: "Robot",
      icon: "mdi:robot-vacuum",
      header_entities: [
        {
          entity: "vacuum.robot",
          visual: "badge",
          rules: [{ state: "cleaning", color: "blue", label: "Cleaning" }],
        },
        {
          entity: "sensor.robot_battery",
          visual: "badge",
          decimals: 0,
          rules: [{ above: 20, color: "green" }],
        },
        {
          entity: "sensor.robot_dustbin_remaining",
          visual: "badge",
          icon: "mdi:delete-variant",
          color: "amber",
          show_value: false,
        },
      ],
      entities: ["sensor.robot_current_room"],
    },
    {
      type: EGC,
      title: "Rooms",
      header_entities: [
        {
          entity: "sensor.robot_current_room",
          name: "In",
          visual: "badge",
          show_name: true,
          color: "teal",
        },
        { entity: "sensor.robot_total_cleanings", visual: "badge", show_icon: false },
      ],
      entities: ["sensor.robot_progress"],
    },
  ],
  "egc-icon-plain": {
    type: EGC,
    title: "Plain icons",
    entities: [
      { entity: "light.living_room", icon_style: "plain" },
      { entity: "cover.living_room_blinds", icon_style: "plain" },
      { entity: "climate.living_room", name: "Thermostat" },
      { entity: "sensor.robot_battery", name: "Robot", visual: "ring", icon_style: "plain" },
      {
        entity: "light.kitchen",
        icon_style: "plain",
        control: "toggle",
        control_position: "lead",
      },
    ],
  },
  "egc-controls-unavailable": {
    type: EGC,
    title: "Unavailable",
    entities: [
      { entity: "light.shed", control: "auto" },
      { entity: "switch.shed_heater", control: "auto" },
      { entity: "climate.shed", control: "auto" },
      { entity: "cover.shed_door", control: "buttons" },
      { entity: "lock.shed", control: "auto" },
      { entity: "select.shed_program", control: "auto" },
      {
        entity: "climate.shed",
        name: "Shed modes",
        control: "segments",
        control_attribute: "hvac_mode",
      },
    ],
  },
  "egc-controls": [
    {
      type: EGC,
      title: "List",
      entities: [
        { entity: "light.living_room", control: "auto" },
        { entity: "cover.living_room_blinds", control: "auto" },
        { entity: "climate.living_room", control: "auto" },
        { entity: "lock.front_door", control: "auto" },
        { entity: "input_select.house_mode", control: "auto" },
        { entity: "script.check_windows", control: "auto" },
      ],
    },
    {
      type: EGC,
      title: "Grid",
      layout: "grid",
      columns: 2,
      entities: [
        { entity: "light.office", control: "auto" },
        { entity: "climate.bedroom", control: "stepper" },
        { entity: "fan.living_room", control: "segments" },
        { entity: "media_player.kitchen_speaker", control: "auto" },
      ],
    },
    {
      type: EGC,
      title: "Row",
      layout: "row",
      entities: [
        { entity: "scene.bright", control: "button" },
        { entity: "scene.dinner", control: "button" },
        { entity: "scene.good_night", control: "button" },
        { entity: "light.garden", control: "toggle" },
      ],
    },
    {
      type: EGC,
      title: "Column",
      layout: "column",
      entities: [
        { entity: "light.office", control: "toggle" },
        { entity: "climate.living_room", control: "stepper" },
        { entity: "cover.awning", control: "buttons" },
      ],
    },
    {
      type: EGC,
      title: "Table",
      layout: "table",
      show_icon: true,
      entities: [
        { entity: "climate.living_room", control: "stepper" },
        { entity: "fan.living_room", control: "segments" },
        { entity: "input_select.house_mode", control: "select" },
        { entity: "switch.garden_pump", control: "toggle" },
        { entity: "cover.garage_door", control: "hold" },
      ],
    },
  ],
  "pf-list": {
    type: PF,
    home: "sensor.power_consumption",
    sources: PF_SRC,
    consumers: PF_CONS,
    consumer_style: "list",
  },
  "pf-list-rooms": {
    type: PF,
    home: "sensor.power_consumption",
    sources: PF_SRC,
    consumer_style: "list",
    consumers: [
      { group: "Living", icon: "mdi:sofa", entities: [PF_CONS[0], PF_CONS[1]] },
      PF_CONS[2],
    ],
  },
  "pf-icon-sizes": {
    type: PF,
    home: { entity: "sensor.power_consumption", icon_size: 60 },
    sources: [
      { ...PF_SRC[0], icon_size: 52 },
      { ...PF_SRC[1], icon_size: 64 },
      { ...PF_SRC[2], icon_size: 36 },
    ],
    consumers: [
      { ...PF_CONS[0], icon_size: 44 },
      PF_CONS[1],
      {
        group: "Office",
        icon: "mdi:desk",
        icon_size: 40,
        entities: [{ ...PF_CONS[3], icon_size: 32 }],
      },
    ],
  },
  "pf-rooms": {
    type: PF,
    home: "sensor.power_consumption",
    sources: PF_SRC,
    consumers: [
      {
        group: "Laundry",
        icon: "mdi:washing-machine",
        entities: [
          { entity: "sensor.washer_power", name: "Washer", icon: "mdi:washing-machine" },
          { entity: "sensor.dryer_power", name: "Dryer", icon: "mdi:tumble-dryer" },
        ],
      },
      {
        group: "Kitchen",
        icon: "mdi:silverware-fork-knife",
        entities: [
          { entity: "sensor.range_hood_power", name: "Range hood", icon: "mdi:stove" },
          { entity: "sensor.dining_light_power", name: "Lights", icon: "mdi:lightbulb" },
        ],
      },
      { entity: "sensor.heat_pump_power", name: "Heat pump", icon: "mdi:heat-pump" },
    ],
  },
  "pf-down": {
    type: PF,
    home: "sensor.power_consumption",
    sources: PF_SRC,
    consumers: PF_CONS,
    direction: "down",
  },
  // a narrow row of consumers: every label below its node, a long name cut
  "pf-labels-below": {
    type: PF,
    home: "sensor.power_consumption",
    sources: PF_SRC,
    consumers: [
      ...PF_CONS,
      { entity: "sensor.dryer_power", name: "Tumble dryer", icon: "mdi:tumble-dryer" },
    ],
    direction: "down",
  },
  // a fixed number of grid rows: the tree fills a taller cell and scales down in a smaller one;
  // a lone consumer sits on the home's axis
  "pf-fill": [8, 4].map((rows) => ({
    type: PF,
    home: "sensor.power_consumption",
    sources: PF_SRC,
    consumers: [PF_CONS[1]],
    other: false,
    grid_options: { columns: 12, rows },
  })),
  // a fixed number of grid rows: the plots take the room the card has (sparkline, columns), a
  // smaller cell shrinks them, a strip keeps its height
  "ec-fill": [
    { entity: "sensor.power_consumption", name: "Power", visual: "sparkline", rows: 3 },
    { entity: "sensor.outdoor_temperature", name: "Outside", visual: "columns", rows: 3 },
    { entity: "sensor.power_consumption", name: "Power", visual: "sparkline", rows: 2 },
    { entity: "binary_sensor.window_kitchen", name: "Window", visual: "strip", rows: 2 },
  ].map(({ rows, ...e }) => ({ type: EC, ...e, grid_options: { columns: 6, rows } })),
  // the plots of a list share the room evenly, the lead stays up by its name, a plain row keeps
  // its height; a grid's cells grow alike
  "egc-fill": [
    {
      type: EGC,
      title: "Living room",
      entities: [
        { entity: "sensor.power_consumption", name: "Power", visual: "sparkline" },
        { entity: "sensor.outdoor_temperature", name: "Outside", visual: "columns" },
        { entity: "light.kitchen" },
      ],
      grid_options: { columns: 12, rows: 7 },
    },
    {
      type: EGC,
      layout: "grid",
      entities: [
        { entity: "sensor.power_consumption", name: "Power", visual: "sparkline" },
        { entity: "sensor.outdoor_temperature", name: "Outside", visual: "sparkline" },
      ],
      grid_options: { columns: 12, rows: 4 },
    },
  ],
  // the weather trend, the wind and rain heroes' bands, the sun path plot and the illuminance
  // trend fill a fixed height too
  "wx-fill": {
    type: "custom:weather-card-pro",
    entity: "weather.home",
    sections: [{ type: "hero" }, { type: "trend", mode: "hourly", hours: 12 }],
    grid_options: { columns: 12, rows: 7 },
  },
  "flow-fill": [
    { type: "custom:wind-card-pro", entity: "sensor.wind_speed", layout: "hero" },
    { type: "custom:rain-card-pro", entity: "sensor.rain_rate_roof", layout: "hero" },
  ].map((c) => ({ ...c, grid_options: { columns: 12, rows: 4 } })),
  "sp-fill": { type: "custom:sun-path-card-pro", grid_options: { columns: 12, rows: 5 } },
  "lux-fill": {
    type: "custom:illuminance-card-pro",
    entity: "sensor.illuminance",
    mode: "trend",
    grid_options: { columns: 12, rows: 6 },
  },
  // cards side by side share their grid row's height: a list keeps its rows at the top, a plot
  // card grows its plots, the power flow tree spreads beside a taller sun azimuth card
  "fill-rows": [
    {
      type: EGC,
      title: "List",
      entities: ["light.living_room", "light.kitchen"],
      grid_options: { columns: 6 },
    },
    {
      type: EGC,
      title: "Plots",
      entities: [
        { entity: "sensor.power_consumption", visual: "sparkline" },
        { entity: "sensor.outdoor_temperature", visual: "columns" },
      ],
      grid_options: { columns: 6 },
    },
    {
      type: PF,
      home: "sensor.power_consumption",
      sources: [PF_SRC[0], { type: "grid", power: "sensor.grid_power" }],
      grid_options: { columns: 6 },
    },
    {
      type: "custom:sun-azimuth-card-pro",
      house: { front: 20 },
      show_sides: true,
      grid_options: { columns: 6 },
    },
  ],
  // fill_height: false keeps a card at its own height beside a taller one (a short room list
  // beside longer ones); a multi trend card sizes to its content and fills a taller row
  "fill-off": [
    {
      type: EGC,
      title: "Short",
      fill_height: false,
      entities: ["light.living_room", "light.kitchen"],
      grid_options: { columns: 6 },
    },
    {
      type: EGC,
      title: "Long",
      entities: [
        "light.living_room",
        "light.kitchen",
        "light.office",
        "sensor.outdoor_temperature",
      ],
      grid_options: { columns: 6 },
    },
    {
      type: "custom:multi-trend-card-pro",
      title: "Outdoor",
      entities: ["sensor.outdoor_temperature", "sensor.outdoor_humidity"],
      grid_options: { columns: 6 },
    },
    {
      type: EGC,
      title: "Long",
      entities: [
        "light.living_room",
        "light.kitchen",
        "light.office",
        "sensor.outdoor_temperature",
      ],
      grid_options: { columns: 6 },
    },
  ],
  // a tile whose header has nothing to show is one row; with a header it is two
  "fill-header": [
    {
      type: "custom:wind-card-pro",
      entity: "sensor.wind_speed",
      header_entities: [
        {
          entity: "sensor.outdoor_temperature",
          visibility: [
            { condition: "numeric_state", entity: "sensor.outdoor_temperature", above: 100 },
          ],
        },
      ],
    },
    { type: "custom:wind-card-pro", entity: "sensor.wind_speed", title: "Wind" },
  ].map((c) => ({ ...c, grid_options: { columns: 12 } })),
  // tiles stay one row under a theme without a card border (Graphite, see SKINS)
  "fill-graphite": [
    { type: EC, entity: "sensor.outdoor_temperature", name: "Plain" },
    { type: EC, entity: "light.kitchen", control: "toggle" },
    { type: "custom:weather-card-pro", entity: "weather.home" },
    { type: "custom:wind-card-pro", entity: "sensor.wind_speed", visual: "flow" },
  ].map((c) => ({ ...c, grid_options: { columns: 6 } })),
  // power flow in a cell too small for its tree: scaled down into the diagram's floor
  "pf-small": {
    type: PF,
    home: "sensor.power_consumption",
    sources: PF_SRC,
    consumers: [PF_CONS[1]],
    grid_options: { columns: 12, rows: 2, min_rows: 1 },
  },
  "pf-styles": [
    {
      type: PF,
      home: "sensor.power_consumption",
      sources: PF_SRC,
      flow_style: "lines",
      idle_links: "faint",
    },
    {
      type: PF,
      home: "sensor.power_consumption",
      sources: PF_SRC,
      flow_style: "arrows",
      idle_links: "hidden",
    },
  ],
  "pf-edge": [
    {
      // an outage (the demo outage sensor is off, so "off" means offline here) with a generator
      type: PF,
      home: "sensor.power_consumption",
      sources: [
        PF_SRC[0],
        PF_SRC[1],
        {
          type: "grid",
          power: "sensor.grid_power",
          offline: { entity: "binary_sensor.grid_outage", state: "off" },
          generator: "sensor.heat_pump_power",
        },
      ],
    },
    {
      type: PF,
      kw_above: 0,
      decimals: { kw: 1 },
      sources: [
        { type: "solar", entity: "sensor.solar_east", name: "East" },
        { type: "solar", entity: "sensor.solar_west", name: "West" },
        {
          type: "battery",
          power: "sensor.battery_power",
          soc: "sensor.battery_soc",
          secondary: "{{ states('sensor.battery_temperature') }} °C",
        },
        { type: "grid", power: "sensor.grid_power", fossil: "sensor.grid_fossil_percentage" },
      ],
      rules: [{ above: 1000, color: "amber", label: "Busy" }],
    },
  ],
  // visibility: hidden parts take no room (the kitchen light is off in the frozen world)
  "vis-sections": {
    type: ESC,
    title: "Living room",
    icon: "mdi:sofa",
    sections: [
      { layout: "row", visibility: KITCHEN_ON, entities: ["light.kitchen"] },
      { layout: "row", divider: true, entities: ["light.living_room", "cover.living_room_blinds"] },
      { layout: "grid", divider: true, visibility: KITCHEN_ON, entities: ["light.bedroom"] },
      {
        layout: "table",
        divider: true,
        entities: [
          "sensor.living_room_temperature",
          { entity: "sensor.living_room_humidity", show_icon: true, visibility: KITCHEN_ON },
        ],
      },
    ],
  },
  "vis-hero": {
    type: EGC,
    layout: "hero",
    title: "Climate",
    header_entities: [{ entity: "sensor.living_room_humidity", visibility: KITCHEN_ON }],
    entities: [
      { entity: "sensor.kitchen_temperature", visibility: KITCHEN_ON },
      { entity: "sensor.living_room_temperature", rules },
      "sensor.bedroom_temperature",
    ],
  },
  "vis-weather": {
    type: "custom:weather-card-pro",
    entity: "weather.home",
    sections: [
      { type: "hero", visibility: KITCHEN_ON },
      { type: "row", divider: true, entities: ["humidity", "wind_speed", "pressure"] },
      { type: "forecast", mode: "daily", divider: true, days: 3 },
    ],
  },
  // a plug-in battery as a charge / discharge pair: the panels fill it while it feeds the home
  "pf-balcony-pair": {
    type: PF,
    sources: [
      { type: "solar", entity: "sensor.balcony_solar_power", name: "Balcony" },
      {
        type: "battery",
        charge: "sensor.balcony_battery_charge_power",
        discharge: "sensor.balcony_battery_discharge_power",
        soc: "sensor.balcony_battery_soc",
        charge_from: "solar",
      },
      { type: "grid", power: "sensor.balcony_grid_power" },
    ],
  },
  // two arrays, the balcony battery fed by its own panels only, a meter that imports and
  // exports at once: both nodes show both values, the roof has no link to the balcony battery
  "pf-two-way": PF_TWO_WAY,
  // a narrow column, the source row's labels side by side: two values each still fit
  "pf-two-way-down": {
    ...PF_TWO_WAY,
    direction: "down",
    sources: [PF_TWO_WAY.sources[1], PF_TWO_WAY.sources[3], PF_TWO_WAY.sources[4]],
  },
  "vis-power-flow": {
    type: PF,
    home: "sensor.power_consumption",
    hide_consumers_below: 20,
    sources: PF_SRC,
    consumers: [
      PF_CONS[0],
      { ...PF_CONS[1], visibility: KITCHEN_ON },
      PF_CONS[2],
      { ...PF_CONS[3], hide_below: 0 },
    ],
  },
  // flow_style none: the active links in their full colour, nothing moving; a renamed Other
  "pf-still": {
    type: PF,
    home: "sensor.power_consumption",
    sources: PF_SRC,
    consumers: PF_CONS.slice(0, 2),
    flow_style: "none",
    other: { name: "Rest of the house", icon: "mdi:home-outline" },
  },
  // a tree in a unit of its own: water in L/min, no state or self-sufficiency on the summary
  "pf-water": {
    type: PF,
    title: "Water",
    icon: "mdi:water",
    decimals: 1,
    sources: [{ type: "grid", power: "sensor.water_flow", name: "Mains", icon: "mdi:water-pump" }],
    consumers: [
      { entity: "sensor.bathroom_water_flow", name: "Bathroom", icon: "mdi:shower" },
      { entity: "sensor.kitchen_water_flow", name: "Kitchen", icon: "mdi:faucet" },
      { entity: "sensor.garden_water_flow", name: "Garden", icon: "mdi:sprinkler-variant" },
    ],
    other: { name: "Rest of the house", icon: "mdi:home-outline" },
  },
  // the energy flow card: today with the picker and its default title …
  "ef-today": { type: EF, home: "sensor.home_energy", sources: EF_SRC, consumers: EF_CONS },
  // … a month as a list with a room, without the picker: the summary names the period …
  "ef-month-list": {
    type: EF,
    title: "Energy",
    icon: "mdi:lightning-bolt",
    period: "month",
    period_picker: false,
    consumer_style: "list",
    sources: EF_SRC,
    consumers: [
      { group: "Utility room", icon: "mdi:washing-machine", entities: EF_CONS.slice(0, 1) },
      ...EF_CONS.slice(1),
    ],
  },
  // … and the heat a heat pump made, as a tree of heat meters (no grid: no self-sufficiency)
  "ef-heat": {
    type: EF,
    title: "Heat",
    icon: "mdi:fire",
    other: false,
    sources: [
      {
        type: "solar",
        entity: "sensor.heat_pump_heat_energy",
        name: "Heat pump",
        icon: "mdi:heat-pump",
      },
    ],
    consumers: [
      { entity: "sensor.heating_ground_floor_energy", name: "Ground floor" },
      { entity: "sensor.heating_upper_floor_energy", name: "Upper floor" },
      { entity: "sensor.hot_water_energy", name: "Hot water" },
    ],
  },
  // the layout card: a grid with a full-width span, a seamless grid with
  // dividers, and masonry over two tracks filled by the cards' sizes
  "lc-grid": {
    type: "custom:layout-card-pro",
    columns: 2,
    cards: [
      {
        type: "custom:entity-card-pro",
        entity: "sensor.outdoor_temperature",
        view_layout: { span: "full" },
      },
      { type: "custom:entity-card-pro", entity: "light.kitchen" },
      { type: "custom:entity-card-pro", entity: "light.living_room" },
      { type: "custom:entity-card-pro", entity: "cover.garage_door" },
      { type: "custom:entity-card-pro", entity: "lock.front_door" },
    ],
  },
  "lc-seamless": {
    type: "custom:layout-card-pro",
    columns: 2,
    card_style: "seamless",
    cards: [
      { type: "custom:entity-card-pro", entity: "light.kitchen" },
      { type: "custom:entity-card-pro", entity: "light.living_room" },
      { type: "custom:entity-card-pro", entity: "cover.living_room_blinds" },
      { type: "custom:entity-card-pro", entity: "climate.living_room" },
    ],
  },
  "lc-masonry": {
    type: "custom:layout-card-pro",
    layout: "masonry",
    columns: ["3fr", "2fr"],
    cards: [
      {
        type: "custom:weather-card-pro",
        entity: "weather.home",
        sections: [{ type: "forecast", mode: "daily", days: 5 }],
      },
      { type: "custom:entity-card-pro", entity: "light.kitchen" },
      { type: "custom:entity-card-pro", entity: "light.living_room" },
      { type: "custom:entity-card-pro", entity: "light.office" },
    ],
  },
  // the layout card's columns by a minimum width: as many tiles of 180 px as fit, a full-width
  // card above them; the same config at the default width and in a wide frame
  "lc-min-width": MIN_WIDTH,
  "lc-min-width-wide": MIN_WIDTH,
  // the swipe card: a card and the start of the next with the dots below (the first one the
  // current page's pill), small tiles two and a half to a page, and unfolded into a grid
  "sw-peek": {
    type: "custom:swipe-card-pro",
    cards: ["living_room", "kitchen", "bedroom", "office"].map((r) => ({
      type: "custom:entity-card-pro",
      entity: `sensor.${r}_temperature`,
      visual: "sparkline",
    })),
  },
  "sw-tiles": {
    type: "custom:swipe-card-pro",
    per_page: 2.5,
    cards: ["living_room", "kitchen", "dining_table", "office", "bedroom", "hallway"].map((r) => ({
      type: "custom:entity-card-pro",
      entity: `light.${r}`,
    })),
  },
  "sw-unfold": {
    type: "custom:swipe-card-pro",
    breakpoints: { 2: { unfold: 4 } },
    cards: ["living_room", "kitchen", "bedroom", "office"].map((r) => ({
      type: "custom:entity-card-pro",
      entity: `sensor.${r}_temperature`,
    })),
  },
  // the heading card: its five styles, with a subtitle, a coloured lead and badges
  "hc-styles": [
    {
      type: HC,
      style: "section",
      title: "Cameras",
      badges: [{ entity: "binary_sensor.motion_hallway", name: "Motion" }],
    },
    {
      type: HC,
      title: "Living room",
      icon: "mdi:sofa",
      badges: [
        "sensor.living_room_temperature",
        "sensor.living_room_humidity",
        "light.living_room",
      ],
    },
    { type: HC, style: "subtitle", title: "Upstairs", icon: "mdi:stairs-up" },
    {
      type: HC,
      style: "big",
      title: "Bedroom",
      subtitle: "Blinds closed",
      icon: "mdi:bed",
      color: "indigo",
      badges: [{ entity: "light.bedroom", show_value: false }],
    },
    {
      type: HC,
      style: "hero",
      title: "Good afternoon",
      subtitle: "Everyone is home",
      badges: ["sensor.outdoor_temperature", { entity: "lock.front_door", style: "filled" }],
    },
  ],
  // the badges' four pills and three sizes
  "hc-badge-styles": [
    {
      type: HC,
      title: "Styles",
      badge_size: "s",
      badges: [
        { entity: "sensor.kitchen_temperature", style: "outline" },
        { entity: "light.living_room", style: "soft" },
        { entity: "lock.front_door", style: "filled" },
        { entity: "media_player.living_room_speaker", style: "plain" },
      ],
    },
    {
      type: HC,
      title: "Sizes",
      badges: [
        { entity: "sensor.kitchen_temperature", size: "s" },
        { entity: "sensor.kitchen_temperature", size: "m" },
        { entity: "sensor.kitchen_temperature", size: "l" },
      ],
    },
  ],
  // what a badge draws: a ring (in every size and style), a bar, a sparkline, a trend, a count, a
  // dot, a picture and a switch
  "hc-visuals": [
    {
      type: HC,
      title: "Rings",
      badge_position: "below",
      badges: [
        { entity: "sensor.battery_soc", icon: { name: "mdi:home-battery", ring: true }, size: "s" },
        { entity: "sensor.battery_soc", icon: { name: "mdi:home-battery", ring: true } },
        { entity: "sensor.battery_soc", icon: { name: "mdi:home-battery", ring: true }, size: "l" },
        {
          entity: "sensor.battery_soc",
          icon: { name: "mdi:home-battery", ring: true },
          style: "soft",
        },
        {
          entity: "sensor.battery_soc",
          icon: { name: "mdi:home-battery", ring: true },
          style: "filled",
        },
        {
          entity: "sensor.battery_soc",
          icon: { name: "mdi:home-battery", ring: true },
          style: "plain",
        },
      ],
    },
    {
      type: HC,
      title: "Energy",
      badge_position: "below",
      badges: [
        { entity: "sensor.power_consumption", visual: "sparkline", format: "power" },
        { entity: "sensor.living_room_temperature", visual: "trend" },
        { entity: "sensor.ev_battery", visual: "bar", icon: "mdi:car-electric" },
        {
          entity: "group.downstairs_lights",
          value:
            "{{ expand('group.downstairs_lights') | selectattr('state', 'eq', 'on') | list | count }}",
          name: "Lights",
          show_name: true,
        },
      ],
    },
    {
      type: HC,
      title: "House",
      badge_position: "below",
      badges: [
        { entity: "person.malte", icon: { type: "image" }, show_name: true, show_value: false },
        {
          entity: "binary_sensor.window_kitchen",
          icon: { type: "dot" },
          name: "Kitchen window",
          show_name: true,
          show_value: false,
        },
        {
          entity: "light.living_room",
          name: "Living",
          show_name: true,
          show_value: false,
          control: "toggle",
        },
      ],
    },
  ],
  // rules on badges (colour, a pill, a still pulse with reduced motion, a value), the value
  // formats and a stale badge
  "hc-rules-formats": [
    {
      type: HC,
      title: "Kitchen",
      icon: "mdi:silverware-fork-knife",
      badges: [
        {
          entity: "sensor.kitchen_temperature",
          rules: [
            { below: 18, color: "blue" },
            { below: 24, color: "green", style: "soft" },
          ],
        },
        {
          entity: "binary_sensor.window_kitchen",
          rules: [
            {
              state: "on",
              color: "red",
              style: "filled",
              value: "Open",
              pulse: true,
            },
          ],
        },
      ],
    },
    {
      type: HC,
      title: "Appliances",
      icon: "mdi:washing-machine",
      badge_position: "below",
      badges: [
        { entity: "sensor.solar_power", format: "power", icon: "mdi:solar-power" },
        { entity: "sensor.washer_remaining", format: "duration" },
        { entity: "sensor.dishwasher_finishes", format: "relative", icon: "mdi:dishwasher" },
        { entity: "sensor.weather_station_battery", stale_after: "30s" },
      ],
    },
  ],
  // badges in their entity's kind's colours (a battery running low, air quality, the wind, a
  // light's own colour, a thermostat heating), none where they say so, and the icon place
  "hc-badge-kinds": [
    {
      type: HC,
      title: "Kinds",
      badge_position: "below",
      badges: [
        "sensor.smoke_detector_battery",
        "sensor.remote_battery",
        "sensor.office_co2",
        "sensor.city_aqi",
        "sensor.wind_speed",
        "light.living_room",
        "climate.living_room",
        "weather.home",
        { entity: "sensor.office_co2", kind: "none" },
      ],
    },
    {
      type: HC,
      title: "Icons",
      badge_position: "below",
      badges: [
        { entity: "sensor.battery_soc", icon: { ring: true } },
        { entity: "person.malte", icon: { type: "image" }, show_name: true },
        { entity: "binary_sensor.window_kitchen", icon: { type: "dot" }, show_name: true },
        { entity: "sensor.outdoor_temperature", icon: false },
        {
          entity: "binary_sensor.window_kitchen",
          rules: [{ state: "on", icon: { type: "dot" }, value: "Open", color: "red" }],
        },
      ],
    },
  ],
  // where the badges sit and what happens to many of them
  "hc-positions": [
    {
      type: HC,
      title: "Inline",
      badge_position: "inline",
      badges: ["sensor.living_room_temperature", "light.living_room"],
    },
    {
      type: HC,
      title: "Centred",
      style: "big",
      align: "center",
      subtitle: "A panel's heading",
      badges: ["sensor.living_room_humidity", "light.living_room"],
    },
    {
      type: HC,
      title: "Wrap",
      icon: "mdi:home",
      badges: [
        "sensor.outdoor_temperature",
        "sensor.living_room_temperature",
        "sensor.kitchen_temperature",
        "sensor.bedroom_temperature",
        "sensor.office_temperature",
      ],
    },
    {
      type: HC,
      title: "Scroll",
      icon: "mdi:home",
      overflow: "scroll",
      badges: [
        "sensor.outdoor_temperature",
        "sensor.living_room_temperature",
        "sensor.kitchen_temperature",
        "sensor.bedroom_temperature",
        "sensor.office_temperature",
      ],
    },
  ],
  // a narrow card: the badges at the end move below the title
  "hc-narrow": {
    type: HC,
    title: "Living room",
    icon: "mdi:sofa",
    badges: ["sensor.living_room_temperature", "sensor.living_room_humidity", "light.living_room"],
  },
  // the heading's badges in another card's header: plain and small unless they say otherwise
  "egc-header-pills": {
    type: EGC,
    title: "Living room",
    icon: "mdi:sofa",
    header_entities: [
      "sensor.living_room_temperature",
      { entity: "sensor.battery_soc", visual: "ring", icon: "mdi:home-battery" },
      { entity: "light.living_room", style: "outline" },
    ],
    entities: ["light.living_room", "cover.living_room_blinds"],
  },
  // fixed rows taller than the content: the entities at the bottom, the title on top
  "egc-vertical-bottom": {
    type: EGC,
    title: "Bottom",
    icon: "mdi:format-vertical-align-bottom",
    layout: "table",
    vertical_align: "bottom",
    entities: [
      { entity: "light.living_room", name: "Light", control: "toggle", show_value: false },
      { entity: "light.desk_lamp", name: "Lamp", control: "toggle", show_value: false },
    ],
    grid_options: { columns: 6, rows: 4 },
  },
  // the poster card (6 × 3 by default): one case per family of poster types, two posters a row
  "pc-entity": [
    {
      type: PC,
      entity: "sensor.power_consumption",
      name: "Power",
      visual: { type: "sparkline", hours: 12 },
      rules: [
        { below: 1000, color: "green", status: "Low" },
        { below: 3000, color: "amber", status: "Normal" },
        { above: 3000, color: "red", status: "High" },
      ],
      badges: ["sensor.solar_power"],
    },
    { type: PC, name: "Welcome", value: "Home", icon: "mdi:home", status: "Good evening" },
  ],
  // the predefined rules: the air's bands, a battery charging (+) with its cell
  "pc-levels": [
    { type: PC, entity: "sensor.living_room_co2", name: "Living room", visual: "sparkline" },
    {
      type: PC,
      entity: "sensor.balcony_battery_soc",
      name: "Battery",
      inputs: {
        charge: "sensor.balcony_battery_charge_power",
        discharge: "sensor.balcony_battery_discharge_power",
      },
    },
  ],
  // a battery without power: its cell alone, the texts short of it; a template sensor made one
  "pc-battery": [
    { type: PC, entity: "sensor.robot_battery", name: "Robot", icon: "mdi:robot-vacuum" },
    { type: PC, entity: "sensor.phone_battery", name: "Phone", kind: "battery" },
  ],
  // columns past the card's edges (the first and last bar cut, no rounded feet); a strip in the padding
  "pc-plots": [
    { type: PC, entity: "sensor.power_consumption", name: "House", visual: "columns" },
    { type: PC, entity: "sensor.living_room_co2", name: "Air today", visual: "strip" },
  ],
  // a gauge takes the room under the top line: three rows and four
  "pc-gauge": [
    {
      type: PC,
      entity: "sensor.living_room_humidity",
      name: "Humidity",
      visual: "gauge",
      min: 0,
      max: 100,
    },
    {
      type: PC,
      entity: "sensor.living_room_humidity",
      name: "Humidity",
      visual: "gauge",
      min: 0,
      max: 100,
      grid_options: { columns: 6, rows: 4 },
    },
  ],
  "pc-weather-sun": [
    { type: PC, entity: "weather.home", name: "Outside" },
    { type: PC, entity: "sun.sun" },
  ],
  // the wind's animated lead and inputs found on its device; the rain filling the poster
  "pc-wind-rain": [
    { type: PC, entity: "sensor.wind_speed", name: "Wind" },
    {
      type: PC,
      entity: "sensor.rain_rate_roof",
      name: "Rain",
      visual: { type: "flow", variant: "drops" },
      inputs: { wind: "sensor.wind_speed", direction: "sensor.wind_direction" },
    },
    {
      type: PC,
      entity: "sensor.wind_speed",
      name: "Wind",
      visual: { type: "flow", variant: "lines" },
    },
    {
      type: PC,
      name: "Outside",
      icon: "mdi:thermometer",
      kind: "trend",
      visual: { hours: 12 },
      series: [
        { entity: "sensor.outdoor_temperature", name: "Temperature", color: "orange" },
        { entity: "sensor.dew_point", name: "Dew point", color: "teal" },
      ],
    },
  ],
  // the domains' controls and backdrops: glow, fan, thermostat, padlock
  "pc-domains": [
    { type: PC, entity: "light.living_room" },
    { type: PC, entity: "fan.living_room" },
    { type: PC, entity: "climate.living_room" },
    { type: PC, entity: "lock.front_door" },
  ],
  "pc-people": [
    { type: PC, entity: "alarm_control_panel.home" },
    { type: PC, entity: "person.malte" },
  ],
  "pc-devices": [
    { type: PC, entity: "media_player.living_room_speaker" },
    { type: PC, entity: "cover.office_blinds", name: "Office blinds" },
    { type: PC, entity: "vacuum.robot" },
    { type: PC, entity: "lawn_mower.garden" },
  ],
  "pc-energy": [
    { type: PC, entity: "sensor.grid_power", name: "Grid", kind: "grid" },
    { type: PC, entity: "sensor.solar_power", name: "Solar", kind: "solar" },
    { type: PC, entity: "sensor.ev_battery", name: "Car", kind: "car" },
    {
      type: PC,
      entity: "sensor.heat_pump_power",
      name: "Heat pump",
      kind: "heat_pump",
      running_above: 50,
    },
  ],
  // bigger than the default: twice as wide, one column wider and one row higher (the plots and
  // the backdrops grow into the room)
  "pc-sizes": [
    { type: PC, entity: "weather.home", name: "Outside", grid_options: { columns: 12, rows: 3 } },
    { type: PC, entity: "climate.living_room", grid_options: { columns: 9, rows: 4 } },
  ],
  // a tile group stretched over a fixed height: a row's lines and a table's rows grow alike, each
  // tile's content centred
  "tg-stretch": [
    {
      type: TG,
      layout: "row",
      title: "Scenes",
      icon: "mdi:palette",
      vertical_align: "stretch",
      tiles: ["scene.bright", "scene.dimmed", "scene.dinner", "scene.movie_night"],
      grid_options: { columns: 12, rows: 6 },
    },
    {
      type: TG,
      layout: "table",
      title: "Switches",
      vertical_align: "stretch",
      tiles: ["switch.coffee_machine", "switch.garden_pump", "switch.shed_heater"],
      grid_options: { columns: 12, rows: 6 },
    },
  ],
  // a tile group's row: on one line shrunk or scrolling (a fade where more tiles are), centred at
  // the column width
  "tg-row-options": [
    {
      type: TG,
      layout: "row",
      overflow: "shrink",
      title: "Shrink",
      tiles: [
        "light.living_room",
        "light.kitchen",
        "sensor.living_room_temperature",
        "sensor.living_room_humidity",
        "person.malte",
      ],
      grid_options: { columns: 12 },
    },
    {
      type: TG,
      layout: "row",
      overflow: "scroll",
      title: "Scroll",
      tiles: [
        "light.living_room",
        "light.kitchen",
        "sensor.living_room_temperature",
        "sensor.living_room_humidity",
        "person.malte",
      ],
      grid_options: { columns: 12 },
    },
    {
      type: TG,
      layout: "row",
      align: "center",
      title: "Centre",
      tiles: ["light.living_room", "sensor.living_room_temperature", "person.malte"],
      grid_options: { columns: 12 },
    },
  ],
  // columns: at most three tiles a line where four would fit
  "tg-row-columns": [
    {
      type: TG,
      layout: "row",
      columns: 3,
      title: "Three a line",
      tiles: [
        "light.living_room",
        "light.kitchen",
        "sensor.living_room_temperature",
        "sensor.living_room_humidity",
        "person.malte",
      ],
      grid_options: { columns: 12 },
    },
  ],
  // padding: false: the tiles flush with the card and each other, square, borderless
  "tg-flush": [
    {
      type: TG,
      title: "List",
      padding: false,
      tiles: ["light.living_room", "climate.living_room", "person.malte"],
      grid_options: { columns: 12 },
    },
    {
      type: TG,
      layout: "row",
      title: "Row",
      padding: false,
      tiles: [
        "light.living_room",
        "light.kitchen",
        "sensor.living_room_temperature",
        "person.malte",
      ],
      grid_options: { columns: 12 },
    },
    {
      type: TG,
      layout: "table",
      title: "Table",
      padding: false,
      tiles: [
        "light.living_room",
        "light.kitchen",
        "climate.living_room",
        "cover.living_room_blinds",
      ],
      grid_options: { columns: 12 },
    },
  ],
  // indent: true, what is below a list tile's line starts at its name: a bar right under a name
  // alone (one row), a value and a bar, a plot to the end edge, a slider, block buttons, the value
  // at the line's end as a plain badge, a tile without an icon; then the same list without indent
  "tg-indent": [true, false].map((indent) => ({
    type: TG,
    title: indent ? "Indent" : "Under the icon",
    ...(indent ? { indent } : {}),
    tiles: [
      { entity: "sensor.phone_battery", name: "Phone", visual: "bar", show_value: false },
      { entity: "sensor.ev_battery", name: "EV", visual: "bar" },
      { entity: "sensor.living_room_temperature", visual: "sparkline" },
      { entity: "light.dining_table", control: "slider" },
      { entity: "cover.living_room_blinds", control: { type: "buttons", position: "block" } },
      {
        entity: "sensor.robot_battery",
        name: "Robot",
        show_value: false,
        visual: "bar",
        badges: [{ style: "plain", icon: false }],
      },
      { entity: "sensor.van_battery", name: "No icon", icon: false, visual: "bar" },
    ],
    grid_options: { columns: 12 },
  })),
  // a tile group's table: one line a tile, the name, the value and one control or visual; at a
  // quarter of the width the rows give way (the status, the name, the control)
  "tg-table": [
    {
      type: TG,
      layout: "table",
      title: "Living room",
      icon: "mdi:sofa",
      tiles: [
        { entity: "light.living_room", name: "Ceiling" },
        { entity: "light.desk_lamp", name: "Desk lamp", control: "slider" },
        { entity: "climate.living_room", name: "Thermostat" },
        { entity: "fan.living_room", name: "Fan" },
        { entity: "cover.living_room_blinds", name: "Blinds" },
        { entity: "lock.front_door", name: "Front door" },
        { entity: "input_select.house_mode", name: "House mode" },
      ],
      grid_options: { columns: 12 },
    },
    {
      type: TG,
      layout: "table",
      title: "Washing machine",
      icon: "mdi:washing-machine",
      tiles: [
        {
          entity: "sensor.washer_status",
          name: "Status",
          show_value: false,
          rules: [{ state: "run", color: "green", status: "Running" }],
        },
        { entity: "sensor.washer_remaining", name: "Remaining" },
        { entity: "sensor.washer_power", name: "Power", visual: "sparkline" },
        { entity: "sensor.power_consumption", name: "House", visual: "trend" },
        { entity: "sensor.phone_battery", name: "Phone", visual: "bar" },
      ],
      grid_options: { columns: 12 },
    },
    {
      type: TG,
      layout: "table",
      title: "Narrow",
      tiles: [
        { entity: "light.living_room", name: "Ceiling" },
        { entity: "climate.living_room", name: "Thermostat" },
        { entity: "cover.living_room_blinds", name: "Blinds" },
        { entity: "sensor.phone_battery", name: "Remote control", visual: "bar" },
      ],
      grid_options: { columns: 6 },
    },
  ],
  // badges without a title: the heading is only as tall as its badges
  "hc-badges-only": {
    type: HC,
    badges: ["sensor.outdoor_temperature", "sensor.living_room_humidity", "light.living_room"],
  },
  // the schedule card's week: today, the line at now, the six-hour lines, its colour
  "sc-week": SC_HEATING,
  // narrow: one letter a day, three times on the axis; a YAML schedule's view only
  "sc-narrow": { type: SC, entity: "schedule.office_hours" },
  // the schedule kind: today's lane on a poster, the next 24 hours on a tile, the edge ribbon, a
  // tile group's list of schedules
  "sc-kinds": [
    {
      type: "custom:poster-card-pro",
      entity: "schedule.heating",
      color: "deep-orange",
      data: [{ key: "temperature", unit: "°C" }],
      grid_options: { columns: 6 },
    },
    {
      type: "custom:poster-card-pro",
      entity: "schedule.hallway_lights",
      visual: { variant: "edge" },
      grid_options: { columns: 6 },
    },
    {
      type: "custom:tile-card-pro",
      entity: "schedule.garden_watering",
      color: "teal",
      data: [{ key: "duration", unit: "min" }],
      visual: { variant: "ahead" },
    },
    { type: TG, title: "Schedules", tiles: ["schedule.heating", "schedule.hallway_lights"] },
  ],
};

// edit mode: a block selected (its handles, the dot under it, the toolbar above it)
for (const theme of THEMES) {
  test(`sc-edit (${theme})`, async ({ page }) => {
    await mount(page, SC_HEATING, { theme });
    const c = page.locator("#root .cell").first().locator("> *");
    await c.locator('.sctl [data-act="edit"]').click();
    await c.locator(".slane").nth(3).locator(".sb[data-id]").last().click();
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    await expect(c).toHaveScreenshot(`sc-edit-${theme}.png`);
  });
}

// the pop-up card: inline in the editor's preview, and open: a sheet from the bottom on a phone, a
// dialog on a wide screen (over the page, in the theme of where the card is)
const PU = {
  type: "custom:popup-card-pro",
  hash: "living-room",
  title: "Living room",
  icon: "mdi:sofa",
  badges: ["sensor.living_room_temperature"],
  cards: [
    { type: "custom:tile-card-pro", entity: "light.living_room" },
    { type: "custom:tile-card-pro", entity: "light.kitchen" },
    {
      type: "custom:tile-card-pro",
      entity: "climate.living_room",
      grid_options: { columns: 12 },
    },
  ],
};
const openPopup = async (page: import("@playwright/test").Page) => {
  await page.evaluate(() => {
    history.pushState(null, "", "#living-room");
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  });
  await page.locator(".pro-cards-popup .sheet tile-card-pro").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  return (await page.locator(".pro-cards-popup .sheet").boundingBox())!;
};
for (const theme of THEMES) {
  test(`pu-edit (${theme})`, async ({ page }) => {
    await mount(page, PU, { theme });
    await page.evaluate(
      () => ((window.pc.card(0) as unknown as { preview: boolean }).preview = true),
    );
    const c = page.locator("#root .cell").first().locator("> *");
    await c.locator(".inline tile-card-pro").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    await expect(c).toHaveScreenshot(`pu-edit-${theme}.png`);
  });
  test(`pu-sheet (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mount(page, PU, { theme, width: 358 });
    const s = await openPopup(page);
    // the sheet and a strip of the scrim above it
    await expect(page).toHaveScreenshot(`pu-sheet-${theme}.png`, {
      clip: { x: 0, y: s.y - 24, width: 390, height: 844 - s.y + 24 },
    });
  });
  test(`pu-dialog (${theme})`, async ({ page }) => {
    await mount(page, PU, { theme });
    const s = await openPopup(page);
    await expect(page).toHaveScreenshot(`pu-dialog-${theme}.png`, {
      clip: { x: s.x - 24, y: s.y - 24, width: s.width + 48, height: s.height + 48 },
    });
  });
}

// cases rendered under a Home Assistant theme from ha.css instead of the default one
const SKINS: Record<string, string> = { "fill-graphite": "graphite", "large-text": "large" };
// one case under the Large text theme (ha-font-size-scale: 1.25): a list's lines and a trend's
// axis strips and gutter grow with the theme's text
const ALL: Record<string, Parameters<typeof mount>[1]> = {
  ...CASES,
  "large-text": [CASES["egc-list"], CASES["mtc-lanes-axes"]],
};
// cases that need a wider column than the 400 px section (list rows show their circles from 380 px
// of tree, after the card's padding)
const WIDTHS: Record<string, number> = {
  "hc-narrow": 260,
  "sc-narrow": 240,
  "pf-list-rooms": 640,
  "pf-two-way-down": 340,
  "ef-month-list": 640,
  // two view columns: the swipe card unfolds
  "sw-unfold": 880,
  "lc-min-width-wide": 900,
  // a tile group's row with room for four tiles a line, capped at three
  "tg-row-columns": 640,
};

shoot(ALL, { skins: SKINS, widths: WIDTHS });

// the energy flow card's calendar, open over the card: a range picked (its band, the button's
// label) and the calendar opened again on it
for (const theme of THEMES) {
  test(`ef-calendar (${theme})`, async ({ page }) => {
    await mount(page, { type: EF, home: "sensor.home_energy", sources: EF_SRC }, { theme });
    const c = page.locator("#root .cell").first().locator("> *");
    const cell = (d: number) => c.locator(".dp-cell:not(.dim)", { hasText: new RegExp(`^${d}$`) });
    await c.locator(".pchip").click();
    await cell(8).click();
    await cell(12).click();
    await c.locator(".pchip").click();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    const a = (await c.boundingBox())!,
      b = (await c.locator(".dp").boundingBox())!;
    const x = Math.min(a.x, b.x) - 8,
      y = Math.min(a.y, b.y) - 8;
    await expect(page).toHaveScreenshot(`ef-calendar-${theme}.png`, {
      clip: {
        x,
        y,
        width: Math.max(a.x + a.width, b.x + b.width) + 8 - x,
        height: Math.max(a.y + a.height, b.y + b.height) + 8 - y,
      },
    });
  });
}
