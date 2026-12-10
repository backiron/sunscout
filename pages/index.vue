<!-- pages/index.vue — SunScout 主页 -->
<template>
  <div>
    <div class="grid">
      <section class="card">
        <h2 style="margin-top: 0">Location &amp; conditions</h2>
        <div style="margin-bottom: 0.75rem">
          <label for="address">Look up an address (free Nominatim geocoding)</label>
          <div style="display: flex; gap: 0.5rem">
            <input
              id="address"
              v-model="addressQuery"
              placeholder="e.g. 121 Wolf Hollow Terrace SE, Calgary"
              style="flex: 1"
              @keyup.enter="searchAddress"
            />
            <button :disabled="geocodeStatus === 'loading' || !addressQuery.trim()" @click="searchAddress">
              Find address
            </button>
          </div>
          <p v-if="geocodeMessage" class="small" style="margin: 0.4rem 0 0" :style="geocodeStatus === 'not-found' || geocodeStatus === 'error' ? 'color: var(--warn)' : ''">
            {{ geocodeMessage }}
          </p>
          <p class="muted small" style="margin: 0.4rem 0 0">
            Street numbers in new communities are often missing from the map — if the lookup fails, enter just the street name + city, or drop a pin on the map.
          </p>
        </div>
        <div style="margin-bottom: 0.75rem">
          <label>Preset cities</label>
          <div style="display: flex; flex-wrap: wrap; gap: 0.5rem">
            <button
              v-for="p in PRESETS"
              :key="p.label"
              @click="applyPreset(p)"
            >
              {{ p.label }}
            </button>
          </div>
        </div>
        <div style="margin-bottom: 0.75rem">
          <label for="label">Listing label</label>
          <input id="label" v-model="label" style="width: 100%" />
        </div>
        <div style="display: flex; gap: 0.75rem; margin-bottom: 0.75rem">
          <div style="flex: 1">
            <label for="lat">Latitude (north is positive)</label>
            <input id="lat" v-model.number="lat" type="number" step="0.0001" style="width: 100%" />
          </div>
          <div style="flex: 1">
            <label for="lng">Longitude (east is positive, west is negative)</label>
            <input id="lng" v-model.number="lng" type="number" step="0.0001" style="width: 100%" />
          </div>
        </div>
        <div style="display: flex; gap: 0.75rem; margin-bottom: 0.75rem">
          <div style="flex: 1">
            <label for="obstruction">Southern shading (estimate)</label>
            <select id="obstruction" v-model="obstruction" style="width: 100%">
              <option v-for="(text, value) in OBSTRUCTION_LABELS" :key="value" :value="value">
                {{ text }}
              </option>
            </select>
          </div>
          <div style="flex: 1">
            <label for="driveway">Driveway orientation</label>
            <select id="driveway" v-model="driveway" style="width: 100%">
              <option v-for="(text, value) in DRIVEWAY_LABELS" :key="value" :value="value">
                {{ text }}
              </option>
            </select>
          </div>
        </div>
        <details style="margin-bottom: 0.75rem">
          <summary class="small">Measured shading angles (optional — measured values take priority)</summary>
          <div style="display: flex; gap: 0.75rem; margin-top: 0.5rem">
            <div style="flex: 1">
              <label>Southeast (°)</label>
              <input v-model.number="obstructionSoutheast" type="number" min="0" max="90" placeholder="Leave blank to use the level" style="width: 100%" />
            </div>
            <div style="flex: 1">
              <label>Due south (°)</label>
              <input v-model.number="obstructionSouth" type="number" min="0" max="90" placeholder="Leave blank to use the level" style="width: 100%" />
            </div>
            <div style="flex: 1">
              <label>Southwest (°)</label>
              <input v-model.number="obstructionSouthwest" type="number" min="0" max="90" placeholder="Leave blank to use the level" style="width: 100%" />
            </div>
          </div>
          <p class="muted small">
            A shading angle is the elevation of a neighbour's house or tree top
            above the horizon to the south. In Calgary the winter sun is only
            about 15° high at noon, so southern shading above 25° blocks almost
            all direct winter sun.
          </p>
        </details>
        <div style="margin-bottom: 0.75rem">
          <label>Southern shading (estimate)</label>
          <div style="display: flex; gap: 0.5rem; align-items: center">
            <button
              :disabled="osmStatus === 'loading' || !score"
              @click="applyOsmShading"
            >
              Estimate shading from OSM building data
            </button>
            <button
              v-if="osmStatus === 'done'"
              @click="clearOsmShading"
            >
              Clear OSM estimate
            </button>
          </div>
          <p v-if="osmMessage" class="small" style="margin: 0.4rem 0 0" :style="osmStatus === 'error' ? 'color: var(--warn)' : ''">
            {{ osmMessage }}
          </p>
          <p class="muted small" style="margin: 0.4rem 0 0">
            OSM only has building outlines and heights, no trees — if large trees block the sun, enter measured angles above.
          </p>
        </div>
        <div style="margin-bottom: 0.75rem">
          <label for="date">Date to view (sun path)</label>
          <input id="date" v-model="selectedDate" type="date" style="width: 100%" />
        </div>
        <div v-if="sunTimes" class="small">
          That day:
          <span v-if="sunTimes.sunrise">Sunrise {{ fmtTime(sunTimes.sunrise) }} · </span>
          <span v-if="sunTimes.sunset">Sunset {{ fmtTime(sunTimes.sunset) }} · </span>
          Noon {{ fmtTime(sunTimes.solarNoon) }} ·
          Daylight {{ ((sunTimes.dayLengthMinutes ?? 0) / 60).toFixed(1) }} hours
          <span v-if="!sunTimes.sunrise">(midnight sun / polar night)</span>
        </div>
        <div style="margin-top: 1rem; display: flex; gap: 0.5rem; flex-wrap: wrap">
          <button class="primary" :disabled="!score" @click="addListing">
            Add to comparison
          </button>
          <button @click="loadSamples">
            Load all 8 measured samples
          </button>
        </div>
      </section>

      <ScoreCard :score="score" :input="input" :year="WINTER_YEAR" />
    </div>

    <div class="grid" style="margin-top: 1.25rem">
      <div class="card">
        <h2 style="margin-top: 0">Map &amp; sun path</h2>
        <SunMap :lat="lat" :lng="lng" :sun-path="sunPath" @pick="pickFromMap" />
      </div>
      <MonthlyChart :points="curve" />
    </div>

    <div style="margin-top: 1.25rem">
      <CompareTable :listings="sortedListings" @remove="removeListing" />
    </div>

    <div style="margin-top: 1.25rem">
      <AiQaPanel />
    </div>

    <div class="card" style="margin-top: 1.25rem">
      <h2 style="margin-top: 0">How this score is calculated</h2>
      <ul class="small">
        <li><strong>Daylight hours (40%)</strong>: average Dec–Feb daylight hours / 12 hours. Exact astronomical calculation.</li>
        <li><strong>South-facing gain (30%)</strong>: the share of effective winter daylight when the sun is in the southern sky and above the shading angle (weighted by altitude).</li>
        <li><strong>Shading (20%)</strong>: converted from the average southern three-sector shading angle; without measurements it uses your self-reported level (none 0° / light 6° / moderate 14° / heavy 24°). "Estimate shading from OSM building data" computes the three-sector angles from nearby building heights and distances (still an estimate — trees are not in the data).</li>
        <li><strong>Driveway (10%)</strong>: orientation proxy — south 100, southeast/southwest 90, east/west 60, northeast/northwest 40, north 25.</li>
        <li><strong>Address lookup</strong>: free Nominatim geocoding (OpenStreetMap data). Street numbers in new communities are often missing from the map; results clearly state whether the match is street-number, street, or community level.</li>
      </ul>
      <p class="muted small">
        Tiers: ≥80 Excellent · 60–79 Good · 40–59 Fair · &lt;40 Poor.
        Shading and driveway are estimates/proxies, for reference only — not home-buying advice.
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { DRIVEWAY_LABELS, OBSTRUCTION_LABELS } from '../lib/types';
import { PRESETS, WINTER_YEAR, useSunscout } from '../composables/useSunscout';

const {
  label,
  lat,
  lng,
  obstruction,
  obstructionSouth,
  obstructionSoutheast,
  obstructionSouthwest,
  driveway,
  selectedDate,
  sortedListings,
  input,
  score,
  curve,
  sunTimes,
  sunPath,
  addressQuery,
  geocodeStatus,
  geocodeMessage,
  searchAddress,
  osmStatus,
  osmMessage,
  applyOsmShading,
  clearOsmShading,
  applyPreset,
  pickFromMap,
  addListing,
  removeListing,
  loadSamples,
} = useSunscout();

function fmtTime(d: Date): string {
  return d.toISOString().slice(11, 16) + ' UTC';
}
</script>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1.25rem;
}
@media (max-width: 820px) {
  .grid { grid-template-columns: 1fr; }
}
</style>
