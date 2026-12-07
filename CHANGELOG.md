# Changelog

## Unreleased

### What's new

- **A dashboard strategy (preview)**: `strategy: { type: custom:pro-cards }` builds a dashboard of your rooms from your areas and floors, in the order set in Settings → Areas.
  - **Overview** (`home`): people, occupied rooms, open windows and rooms heating in the header; per floor a poster for each room (its light, the temperature, its covers and heating; badges while it is occupied, a window is open, it heats, or its heating is off its schedule, with a tap back to it) that opens the room's pop-up (light and scenes, shading, heating, its other devices).
  - **Lights** (`lights`): lights on and the rooms lit in the header; per floor a switch for its lights and a light poster for each room (its brightness, or its scenes as buttons) that opens a light pop-up (the room light, each lamp, the scenes). A tap on a room poster's icon switches its light.
  - **Climate** (`climate`): the heating, the rooms heating and open windows in the header; per floor a climate poster for each heated room (its temperature, glowing while it heats, the heating's power over the last day, off its schedule, a window open) that opens a climate pop-up (its target, back to the schedule, its windows, its temperature over the last day).
  - **Covers** (`covers`): the covers open, moving and each awning out in the header; per floor up and down for its covers and a poster for each room drawing its cover at its position (several moved as one) that opens a pop-up (each cover's slider and slats, all at once, the room's windows); awnings, gates and garage doors outside the rooms, the gates without buttons.
  - **Security** (`security`): what Home Assistant's own security panel finds, by device class, in a view about as tall as three rows of posters. In the header, each detector while it alerts, the alarm panels, how many doors, windows, gates and locks are open, and "All secure" while none is. The view picks its column count (up to four on a wide screen, three on a tablet) so that no column stays empty and the tallest is shortest, and the rows of posters above follow it, so all line up: the alarm panels (armed or not, red while triggered, their modes as buttons), then the cameras with their pictures. The last day's activity (Home Assistant's logbook) takes the first column; the others hold, in their order and each whole unless it is too tall to read whole, the windows and doors by floor (a tile per room saying how many are open, a tap opens its pop-up; those in no area apart), the detectors that need care (an alarm, gone, a low battery or a fault, else one tile saying all are fine that opens them all), and the ways in (locks, gates and garage doors) with their controls. On a phone one below the other, the log last. A hidden room hides its tile, not the house's detectors, locks and cameras; a weather station's rain sensor is no leak.
  - **Weather** (`weather`): the outside as a mosaic of cards: the weather card (now, the next 6 hours, the next days), the sun's day, where the sun stands over the house, the last 24 hours of temperature, wind and rain, rain, pressure and wind as posters, UV, humidity and dew point as tiles; the temperature, wind and today's rain in the header. The weather station is the device that measures wind, rain or pressure, the outside its area; what neither has comes from the weather entity's attributes; `weather:` pins the entity and each sensor. What a house does not have closes up.
  - **Poster rows**: every view's posters stay one row, four beside each other on a wide screen and three where the section spans two view columns, never more than the view's largest row has; more swipe, that many a page. On a phone they wrap in twos. `room_layout` (for every view, or a view's own) lays the rooms out otherwise: `by: none` puts every room in one row, `overflow: wrap` breaks into the next row, `floor_headings: false` hides the floors' headings (their all on / off and all up / down then sit in the header).
  - **Your own parts**: `views` orders the views and takes views of your own; each view's `sections` and `header.badges` place your sections and badges among the generated ones (`[header, <your section>, rooms]`).
  - **Options** per room (`rooms.<area id>`, `rooms._` for every room): `hidden`, `name`, `icon`, the entities that play a part (`light`, `climate`, `presence`, `windows`, `temperature`, `heating: { mode, resume, back_on }`), `light_control: slider | scenes`, and `scenes` (`show`, `names`, `looks`: an icon and a colour while it runs, by the scene's name or entity id).
  - **What it reads**: a room's light group (also one in no area), its scenes and the Hue select that says which runs; door and window contacts (not an appliance's door); a room's own climate whose `auto` is its schedule (tado, Homematic IP Cloud, Bosch SHC, Netatmo; not yet tried on real ones) and a mode sensor, a resume button and a time back on beside it. Its sections also go into a dashboard of your own (`custom:pro-cards-header`, `custom:pro-cards-rooms`, `custom:pro-cards-lights`, `custom:pro-cards-climate`, `custom:pro-cards-covers` with `floor`, or `outside: true`, `custom:pro-cards-security` with `part: columns | alarm | cameras | openings | access | detectors`, `custom:pro-cards-weather`). In English and German for now.

## 3.4.0 – Flow colours

_Beta_

### What's new

- **`variant: tinted` on a hold**, as on the switch beside it.
- **A room's `color`** on the power and energy flow cards colours its icon; the editor's field for it now works.
- **`summary: false`** on the power and energy flow cards leaves out the line above the tree.
- **Swipe card**: `height: rows` makes every card as tall as the tallest, each at least the rows its grid options ask for, as in a section: a poster with little on it (a camera's picture) keeps a poster's height. `equal` and `auto` are as they were.
- **A rule reads another entity:** `rules: [{ entity: binary_sensor.window_kitchen, state: "on", color: blue }]` matches that entity's state, or its `attribute`, in place of the card's own, on posters, tiles, badges and buttons. [Rules](https://malte-wessel.github.io/pro-cards/cards/look#rules)
- **A value of other entities:** `value: { entity: climate.kitchen, attribute: current_temperature }`, or how many are on: `value: { count: [binary_sensor.window_a, binary_sensor.window_b] }` (with `attribute` and `state`: how many are in that state), on posters, tiles, badges and buttons. [Values of other entities](https://malte-wessel.github.io/pro-cards/cards/look#values-of-other-entities)

### Changed: existing cards look different

- Power and energy flow: a source's `color`, or its matching rule's, now colours its lines and its share of the home ring, not only its icon.

### Fixes

- Power and energy flow: with many sources, labels no longer slip under their nodes, onto each other or across the lanes into the home.
- A badge's pill grows with a theme's larger text instead of letting it run over its edge.
- A plain badge without an icon shows its rule's or `color`'s colour on its value.
- A badge's or a button's rule with `status` now says to write `value` instead.

## 3.3.0 – Schedules and pop-ups

_2026-11-30_

### What's new

- **New pop-up card** (`custom:popup-card-pro`): cards in a pop-up that any card's navigate action to its hash opens (`navigation_path: "#kitchen"`). On a phone a sheet you drag up to the full height and down to close, on a wide screen a dialog; the back button closes it. [Pop-up](https://malte-wessel.github.io/pro-cards/cards/popup-card)
- **New schedule card** (`custom:schedule-card-pro`): a schedule helper's week, when it changes next and each block's data. [Schedule](https://malte-wessel.github.io/pro-cards/cards/schedule-card)
- **Edit a schedule on the card** with a mouse, a finger or the keyboard: select, move, copy, resize and draw blocks; Done saves the week. [Editing](https://malte-wessel.github.io/pro-cards/cards/schedule-card#editing-on-the-card)
- **Schedules on tiles and posters:** the `schedule` kind shows when it changes next and the day's blocks. [Kinds](https://malte-wessel.github.io/pro-cards/cards/kinds#schedule)
- **A ring of another entity:** `icon: { ring: sensor.valve }` draws another entity's value around the icon, on posters, tiles and badges. [Look](https://malte-wessel.github.io/pro-cards/cards/look#the-places)
- **Plots on one scale:** `min` and `max` on a sparkline or columns visual, so cards side by side can be compared (`visual: { type: columns, max: 100 }`). [Look](https://malte-wessel.github.io/pro-cards/cards/look#plots-on-one-scale)
- **`secondary: false`** leaves the line under a poster's or tile's value out, the kind's too.

### Changed: existing cards look different

- **Schedule tiles and posters** show when they change next and today's blocks instead of On or Off (a tile is two rows high); `visual: false` leaves the blocks out.
- **Plots of the card's own entity** use the `min` and `max` written on the card, as its bar, gauge and ring do: columns are as bright as they are tall.
- **A plot's axis** (`axis: true`) is a row above the drawing: the scale's range on the left, the window (`24 h`) on the right.
- **A soft badge's name** is in the badge's colour, as its value is.
- **Container editors** (layout, swipe, tile group) number their cards' tabs, as Home Assistant's stack editor does, with the card's name as the tooltip.

### Fixes

- A container editor's tabs past the first few could not be reached with a mouse; where they are still wider than the editor, chevrons scroll them now.
- A plot of another entity (`src`) writes that entity's unit and precision in its tooltip and axis ("16.0 %", not "16").
- A poster's and a tile's columns stand on the card's edge: the lowest 4 px were cut off, so a small value showed no column.

## 3.2.0 – Timers that count down, names by their parts

_2026-11-20_

### What's new

- **Timers count down:** a timer's time left is its value, every second, with a bar below that shrinks with it; paused, it says so. [Kinds](https://malte-wessel.github.io/pro-cards/cards/kinds#timer)
- **`format: clock`** writes a duration or the time until a date as a clock (1:12:00); `duration` and `clock` count down to a date every second. [Badges](https://malte-wessel.github.io/pro-cards/cards/badges#format-and-staleness)
- **Names by their parts**, as Home Assistant's own cards: `name: [{ type: area }, { type: entity }]` (also `device`, `floor`, `text`), following renames, on every card that names an entity; the visual editor offers Home Assistant's name picker. [Tile](https://malte-wessel.github.io/pro-cards/cards/tile-card#names)
- **`format` on a tile's and a poster's value** (`power`, `duration`, `clock`, `relative`), also in the visual editor.

### Changed: existing cards look different

- **Timers:** a timer tile or poster showed Active or Paused; it now shows the time left with a bar below (a tile is two rows high). `visual: false` leaves the bar out.
- **Controls below the value come before the visual** below it on a poster and a tile.
- **A poster short of height drops its bar** before it draws the value smaller.

### Fixes

- A control below the value no longer sits under a plot along the bottom, cut off by the card's edge.
- Bars, gauges, a battery's segments and the icon's ring fill to the value shown where the state is no number (a cover's position, a light's brightness, a fan's speed, a plug's power).
- The visual editor offers a timer's presets only where the timer has some.
- A tile group and a seamless layout card blur a glass theme's background once, not again per card.
- A tile group takes UIX (`uix`); `card_mod` and `uix` style a tile inside a tile group; the schema accepts both.
- Docs: glass themes, and card_mod or UIX rules inside a tile group. [Colours](https://malte-wessel.github.io/pro-cards/guide/colours#theme-variables)

## 3.1.0 – Buttons that show state, tile group rows

_2026-11-13_

### What's new

- **Buttons that show state:** the poster's and the tile's own buttons (`control: { type: buttons }`) take a badge's keys: `name` and `show_name`, `attribute`, `value` and `show_value`, `unit`, `decimals`, `prefix`, `suffix`, and `rules` that set the icon, the colour, the text, a pulse and whether the button is filled (`active`). A room's poster can carry its lights, blinds, windows and heating in one row, and with `visibility` show only what needs attention. [Controls](https://malte-wessel.github.io/pro-cards/cards/controls#buttons-that-show-state)
- **A rule's own `attribute`:** a rule on a button, a badge, a tile or a poster can read an attribute in place of the shown value, such as a thermostat's `hvac_action` beside its temperature. [Look](https://malte-wessel.github.io/pro-cards/cards/look#rules)
- **Tile group rows:** `overflow` says what a row does with tiles that do not fit (`wrap`, `shrink` on one line, or `scroll`), `align` where its tiles sit (`stretch`, `start`, `center`, `end`, `space-between`), `columns` the most tiles on a line. [Tile group](https://malte-wessel.github.io/pro-cards/cards/tile-group-card#row)
- **Tile group lists beside the icon:** `indent: true` on a list starts what a tile draws below its line (a bar, a plot, a slider, buttons) at its name, beside the icon, so the icons keep one column and everything else lines up in the next. [Tile group](https://malte-wessel.github.io/pro-cards/cards/tile-group-card#below-the-line)
- **Tile groups without padding:** `padding: false` puts the tiles flush with the card and each other, square and without borders. [Tile group](https://malte-wessel.github.io/pro-cards/cards/tile-group-card#without-padding)

### Changed: existing cards look different

- **Buttons fill by state:** a button of your own fills while its entity is active, as Home Assistant colours it: a window or a door open, motion or smoke seen, a person home, a thermostat while it heats or cools. Before, only buttons that switch their entity filled. A sensor, a number, a scene and a script stay grey.
- **Today's low and high only on the poster:** a temperature or humidity tile no longer shows them; the poster words them as today's (Today 19.1–21.6 °C). [Kinds](https://malte-wessel.github.io/pro-cards/cards/kinds#temperature-and-humidity)
- **Attributes as Home Assistant writes them:** an `attribute` you name on a tile, a poster, a badge or a button shows with its unit and in Home Assistant's words ("21.6 °C", "Heating" where it read "heating"). A light's brightness still shows 0–255. A `unit` or `decimals` of your own still win.

### Fixes

- A hold button (`control: hold`) that switches its entity is filled while it is on.
- A tile leaves out buttons below its line that do not fit, instead of cutting them off.

### Deprecated, gone in 4.0

- A button's `label` is `name` with `show_name: true`, and its `action` is `tap_action`. [Moving](https://malte-wessel.github.io/pro-cards/guide/migrating#button-keys)

## 3.0.0 – Poster and tile cards, energy flow, heading and swipe cards

_2026-11-12_

Requires Home Assistant 2026.4 or newer. [Moving to 3.0](https://malte-wessel.github.io/pro-cards/guide/migrating) maps the older cards and keys to the new ones.

### New cards

- **Tile** (`custom:tile-card-pro`): one entity as a compact tile, the icon, the name and one line with its value and status, its controls at the end of the line. `vertical: true` stacks it as Home Assistant's tile does. The entity card's successor.
- **Poster** (`custom:poster-card-pro`): one entity large, drawn the way it is: a light's glow, a fan's turning blades, a thermostat warm or cool, a player's cover art, a cover's window, a robot's path, wind and rain as animated fields, the sun's day.
- **Tile group** (`custom:tile-group-card-pro`): several tiles on one card under a header, as a list, a row or a table. The entity group card's successor.
- **Heading** (`custom:heading-card-pro`): a heading without a card around it, in five styles, with a subtitle and badges.
- **Energy flow** (`custom:energy-flow-card-pro`): the power flow's tree over a day, week, month or year from the energy statistics, with a period picker or following the energy dashboard's.
- **Swipe** (`custom:swipe-card-pro`): any cards in a strip you swipe through, with a page per card or several, and breakpoints by view columns.

### What's new

- **Kinds:** a tile and a poster recognise what an entity is (a light, a thermostat, a cover, a battery, the weather, a car, an appliance and more) and bring its icon, colours, statuses, controls and visual. `kind`, `icon`, `visual` and `rules` change any part of it. [Kinds](https://malte-wessel.github.io/pro-cards/cards/kinds) · [Look](https://malte-wessel.github.io/pro-cards/cards/look)
- **Controls on the card:** switches, sliders, steppers, segments, selects, buttons and a date picker for every domain Home Assistant's tile covers. `attribute` names what a control sets, such as a light's colour temperature or a fan's direction; a light's favourite colours and a cover's favourite positions come from Home Assistant. [Controls](https://malte-wessel.github.io/pro-cards/cards/controls)
- **Badges** are written the same way on the tile, the poster, the tile group and the heading, and in the weather and flow cards' headers: an icon or picture, a name, a value, a small chart and a switch. [Badges](https://malte-wessel.github.io/pro-cards/cards/badges)
- **Visual editors** for every current card, including the layout, swipe and tile group cards, which edit their cards in tabs. Picking an entity in the card picker suggests the cards that fit it. The docs' [Playground](https://malte-wessel.github.io/pro-cards/playground) runs the editors beside the YAML.
- **Layout card:** `min_column_width` fits as many columns as there is room for; `rows` sizes the first rows.
- **`vertical_align`** on the tile and the tile group; `stretch` lets a group's tiles share a fixed height.
- **Power and energy flow:** evenly spaced columns and lanes, other units (water, heat), `flow_style: none`, a renamable Other node, badges.
- Numbers and times follow the profile's number format, 12 / 24 hour clock and time zone.

### Deprecated, gone in 4.0

- The entity, entity group, entity sections, wind, rain and illuminance cards. They still work and say so once in the browser console. Use the tile, the poster, the tile group and the layout card instead; the illuminance card has no successor.
- `header_entities` on the weather and flow cards: use `badges`.
- Multi trend card: `hours_to_show` and `smoothing_minutes` are `hours` and `smoothing`.
- A badge rule's `label` (2.9 betas) is `value`.
- Weather card: a rule's `label` is `status`, and its entity sections give way to a tile group beside it.

### Breaking

- Weather card: `hover` is on by default, as on the tile; `hover: false` turns it off.

### Fixes

Among many, a trend with its value axis no longer freezes the browser on a flat line, a lock that needs a code asks for it, buttons an entity does not support are left out, a heat / cool thermostat gets a stepper per target, and the power flow no longer counts leftover power as export without a grid.

## 2.8.0 – Layout card and theme-aware sizing

_2026-10-25_

- **New layout card** (`custom:layout-card-pro`): arrange any cards inside a section as a `grid` (columns, tracks, spans) or as `masonry`. Breakpoints count view columns, each card is placed through its `view_layout`, and `card_style: seamless` joins the cards into one surface, painted once (a translucent theme colour does not stack). YAML only for now
- Icons are sized like Home Assistant's tile card (a 24 px icon in a 36 px circle), so Pro tiles match the built-in ones
- `icon_style: plain` draws an icon without its circle, still aligned with circled icons
- `show_entity_picture: true` shows an entity's picture (a person's photo, a cover, a snapshot) in place of its icon, as on Home Assistant's tile card
- Entity cards no longer show the history window (`12 h`) in the header; a strip still labels its own axis
- Power flow: `icon_size` on any node, including `other`
- Power flow: a solar-fed battery given as a `charge` / `discharge` pair shows both values while it charges and discharges at once (`252 W ↓` over `221 W ↑`) instead of the net value; its label keeps a line for the second value, so such a card is one line taller
- Power flow: `charge_from` takes the entity of a solar source (or a list of them), so a battery is charged only by its own panels and the other arrays get no link to it
- Power flow: `both_ways: true` on a grid's `import` / `export` pair, for a meter that does not net its phases: the grid imports and exports at once and its node shows both values
- Text follows Home Assistant's typography variables (`ha-font-size-*`, `ha-font-weight-*`, `ha-tile-info-*`), so a theme can size the cards' text
- Icons follow a theme's `ha-tile-icon-border-radius` and `tile-icon-opacity`
- Docs: recipes and a showcase for the layout card, a list of every theme variable the cards read, and a **Large text** example theme
- Fix: a card whose entities change while its history loads no longer shows the old history (or "No data") until the next refresh, and a failed history request is retried once a minute instead of on every update
- Fix: power flow links follow their labels when a value changes width (`980 W` → `1.02 kW`): the lines no longer stay behind, and the dots keep running instead of restarting on narrow cards
- Fix: power flow: an idle (dashed) link no longer covers an active line it shares a stretch with, such as an idle battery → grid track over solar exporting to the grid
- Fix: weather forecast days keep their day icon after sunset; forecast hours take the night icon when the sun is down at that hour
- Fix: the rain card animates in/h, mm/d and in/d rates and in or cm totals by their real amount (an in/h sensor counted as nearly dry)
- Fix: history axes keep their ticks on the hour and the days on midnight across a daylight saving change
- Faster updates: an entity card redraws only the rows a state change touches, weather forecasts and charts only when the forecast changes, and numbers and times are formatted without rebuilding a formatter each time
- Wind and rain: off-screen bands stop animating, the wind lead moves without layout work, and a sensor hovering at a threshold no longer rebuilds the field over and over
- Fix: a row tapped by a pointer released over it after a cancelled press (a scroll) no longer runs its action
- Fix: a value from a template shows blank until Home Assistant answers, not "Unavailable"
- Fix: weather: a refused forecast is asked for again a minute later; days stamped at a UTC midnight show under their own date; the condition takes its night icon at sunset with any icon set, and an icon set like `phu:` shows on the tile and hero too
- Fix: the rain card's lead follows the rate again after a dry spell
- Fix: the wind card animates a Beaufort force by the speed it stands for
- Fix: illuminance: `min_lx` below 0.1 sets the bottom of the scale, and a `min_lx` that is not below `max_lx` is a config error
- Fix: power flow: a grid running on its generator counts in the home ring as generator power only
- Fix: sun azimuth: the sun's dot and beam agree with the text around sunrise and sunset
- Fix: colours given as `#rgba` or `#rrggbbaa` blend correctly; `true` and blank values no longer count as numbers

## 2.7.1 – Safer colours, centred gauges

_2026-10-21_

- Colours and icons from configs, templates and attributes can no longer inject markup; a colour must be a plain colour token
- Grid cells and entity tiles centre a `ring` or `gauge` in the room they have
- Docs: install through HACS by searching for Pro Cards

## 2.7.0 – Sun azimuth card, cards fill their height

_2026-10-20_

- **New sun azimuth card** (`custom:sun-azimuth-card-pro`): where the sun is around your house today, as a sky `dial` or a `3d` scene with the house, its roof and its lit sides
- Every card takes the height it is given, as Home Assistant's cards do, so cards side by side line up. `fill_height: false` keeps a card at its own height
- Plots (sparklines, columns, trends, flow bands) grow into that height; tiles without a plot centre their content
- Tiles and the multi trend card size to their content (`rows: auto`)
- Power flow: rings on the grid (low-carbon share) and solar (`peak`) nodes, `idle_below`, and calmer label placement with `direction: down`

## 2.6.0 – Smoother lines

_2026-10-18_

- Sparklines and trends average the history into wider buckets, so noisy sensors draw calm lines; `smoothing_minutes` sets the bucket
- A rule `label` shows in row, column and table items and in header entities
- Power flow: `charge_from: solar` for batteries fed by their own panels
- Multi trend: `rules` colour a series by its current value

## 2.5.0 – Visibility for parts of a card

_2026-10-12_

- `visibility` on entities, sections, header items, buttons, power flow nodes and multi trend series, with Home Assistant's conditions plus `template`. Hidden parts take no room
- Power flow: `hide_consumers_below` / `hide_below` hide idle consumers without blinking
- Styles from UIX or card-mod survive a config change
- Docs: a Visibility guide

## 2.4.0 – Title actions

_2026-10-10_

- `title_tap_action` makes a card's title run an action, e.g. open the room's dashboard
- Header badges carry their icon inside the pill; dividers run edge to edge

## 2.3.1 – Centred icons

_2026-10-10_

- Icons sit exactly centred in buttons, chips and headers (they were 1–2 px low)

## 2.3.0 – Your own buttons

_2026-10-10_

- `control: buttons` with a list in `control_options`: a row of scene, script or switch buttons, each with its own action, colour, icon and label
- A literal `value: ""` is a blank value instead of unavailable

## 2.2.2 – Schemas online

_2026-10-07_

- The JSON Schemas are published with the docs site, so editor completion works with the URL the README names
- Docs: the sizing guide covers every card; fixes across the languages, weather and controls pages

## 2.2.1 – Changelog on the site

_2026-10-06_

- Docs: a changelog page
- Docs: pages no longer scroll by themselves on an iPhone

## 2.2.0 – Controls

_2026-10-06_

- Controls on the entity cards: `control: auto` picks what the domain needs (switches, sliders, steppers, covers, fans, locks, scripts, media, selects), or choose one with `control`. Placed on the line, under it or on the icon
- Optimistic values, hold to confirm, and full keyboard and screen reader support
- Docs: a Controls page; the demo home gained fans, locks, helpers and a garage door

## 2.1.0 – Stacked row items

_2026-10-04_

- Row and column items stack the value under the name and show it by default; rows spread over the width, columns sit at the start

## 2.0.0 – New card names

_2026-10-04_

- **Breaking:** every card type ends in `-pro` (e.g. `custom:entity-card-pro`), so the names no longer collide with other custom cards. Update the `type:` of every Pro Card in your dashboards
- A card whose name is already taken is skipped with a console message instead of breaking the whole bundle

## 1.7.1 – Undistorted trends

_2026-10-01_

- Multi trend and weather trends are drawn at their real height instead of being stretched
- Sun path: a header like the other cards', with an `icon` option
- Docs: three showcase dashboards and cards grouped into Entities, Energy and Weather

## 1.7.0 – Power flow card

_2026-10-01_

- **New power flow card** (`custom:power-flow-card`): solar, battery and grid feeding the home and its consumers as a tree with animated flow, a summary line and self-sufficiency

## 1.6.0 – Rain card

_2026-10-01_

- **New rain card** (`custom:rain-card`): rain rate and today's total as a tile or hero with falling drops, ripples or a filling gauge

## 1.5.2 – Wind turns smoothly

_2026-09-30_

- Wind card: the flow turns smoothly to a new direction

## 1.5.1 – Steady wind flow

_2026-09-30_

- Wind card: the flow no longer restarts when the speed or gusts change

## 1.5.0 – Wind card

_2026-09-30_

- **New wind card** (`custom:wind-card`): speed, direction and gusts as a tile or hero with an animated particle field in four styles

## 1.4.0 – Weather card

_2026-09-30_

- **New weather card** (`custom:weather-card`): a weather entity as a tile or as sections: hero, entity groups, a forecast trend and forecast rows
- Row and column values end in an ellipsis instead of overlapping

## 1.3.0 – Languages

_2026-09-30_

- The cards speak the language of your Home Assistant profile: twelve languages, editors included

## 1.2.0 – Sun path tooltip

_2026-09-30_

- Sun path: a tooltip with time and elevation, a 24 hour window around solar noon, ticks at sunrise, noon and sunset

## 1.1.0 – Illuminance band

_2026-09-30_

- Illuminance: `band` is the default `mode`; the trend plot got clearer axes and zones

## 1.0.2 – Polish and new brand

_2026-09-29_

- Row items show the name below the icon; fixes to hover rings, lane labels and card shadows
- New logo and colours; a theme picker on every docs example

## 1.0.1 – No ripple

_2026-09-29_

- Entity rows and the multi trend header no longer show Home Assistant's ripple

## 1.0.0 – Initial release

_2026-09-29_

- Entity, entity group, entity sections, multi trend, sun path and illuminance cards
