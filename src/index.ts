// Pro Cards – bundle entry. Each card registers its own custom element(s) on import.
// the strategies first: Home Assistant waits only 5 s for a strategy's element
import "./strategy/index.ts";
import "./poster-card.ts";
import "./tile-card.ts";
import "./tile-group-card.ts";
import "./heading-card.ts";
import "./multi-trend-card.ts";
import "./sun-path-card.ts";
import "./sun-azimuth-card.ts";
import "./schedule-card.ts";
import "./weather-card.ts";
import "./power-flow-card.ts";
import "./energy-flow-card.ts";
import "./layout-card.ts";
import "./swipe-card.ts";
import "./popup-card.ts";
// deprecated (3.0), removed in 4.0: last in the card picker
import "./entity-card.ts";
import "./entity-group-card.ts";
import "./entity-sections-card.ts";
import "./wind-card.ts";
import "./rain-card.ts";
import "./illuminance-card.ts";

console.info(
  `%c PRO-CARDS %c v${__VERSION__} `,
  "color: white; background: #2f5bf5; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #2f5bf5; background: white; font-weight: 700; border-radius: 0 4px 4px 0;",
);
