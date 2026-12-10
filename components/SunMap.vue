<!-- components/SunMap.vue — OpenStreetMap + Leaflet 免费瓦片，无需任何 key -->
<template>
  <div>
    <div ref="mapEl" class="map" />
    <p class="muted small" style="margin-top: 0.5rem">
      Click the map to move the pin. The orange line is the sun path for the
      selected date (one point every 30 minutes); basemap © OpenStreetMap
      contributors.
    </p>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { SunPathPoint } from '../lib/score';

const props = defineProps<{
  lat: number;
  lng: number;
  sunPath: SunPathPoint[];
}>();

const emit = defineEmits<{
  (e: 'pick', lat: number, lng: number): void;
}>();

const mapEl = ref<HTMLDivElement | null>(null);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let map: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let marker: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let pathLayer: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let L: any = null;

function pathLatLngs() {
  if (!L) return [];
  // Schematic radius only (shows direction, not a real feature): ~450 m so
  // the whole winter arc fits inside the default zoom-15 view. At 0.012
  // (~1.3 km) the southern arc fell outside the viewport and Leaflet
  // clipped every path segment to M0 0.
  const R = 0.004;
  return props.sunPath.map((p) => {
    const az = (p.azimuth * Math.PI) / 180;
    return L.latLng(
      props.lat + Math.cos(az) * R,
      props.lng + (Math.sin(az) * R) / Math.cos((props.lat * Math.PI) / 180),
    );
  });
}

function redrawPath() {
  if (!map || !L) return;
  if (pathLayer) {
    map.removeLayer(pathLayer);
    pathLayer = null;
  }
  const pts = pathLatLngs();
  if (pts.length > 0) {
    // A polyline cannot contain child layers (it has no addLayer), so the
    // line and its dots live in a LayerGroup; adding a marker to the
    // polyline itself throws "addLayer is not a function".
    const layers = [L.polyline(pts, { color: '#e8a13a', weight: 3 })];
    props.sunPath.forEach((p, i) => {
      layers.push(
        L.circleMarker(pts[i], {
          radius: 3,
          color: p.altitude > 10 ? '#e8a13a' : '#7aa7c7',
          fillColor: p.altitude > 10 ? '#e8a13a' : '#7aa7c7',
          fillOpacity: 0.9,
        }),
      );
    });
    pathLayer = L.layerGroup(layers).addTo(map);
  }
}

function moveMarker() {
  if (!map || !L || !marker) return;
  marker.setLatLng([props.lat, props.lng]);
  map.panTo([props.lat, props.lng]);
}

onMounted(async () => {
  const leaflet = await import('leaflet');
  L = leaflet.default ?? leaflet;
  if (!mapEl.value) return;
  map = L.map(mapEl.value).setView([props.lat, props.lng], 15);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  const icon = L.icon({
    iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
    iconRetinaUrl:
      'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
    shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41],
  });
  marker = L.marker([props.lat, props.lng], { icon }).addTo(map);
  map.on('click', (e: { latlng: { lat: number; lng: number } }) => {
    emit('pick', e.latlng.lat, e.latlng.lng);
  });
  redrawPath();
  // The container can still be settling when the map is created (layout
  // shift after mount), leaving Leaflet with a stale size and a grey
  // un-tiled strip. Re-measure once layout has settled.
  requestAnimationFrame(() => map.invalidateSize());
  setTimeout(() => map.invalidateSize(), 300);
});

function onResize() {
  if (map) map.invalidateSize();
}

window.addEventListener('resize', onResize);

watch(() => [props.lat, props.lng], moveMarker);
watch(() => props.sunPath, redrawPath);

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
  if (map) {
    map.remove();
    map = null;
  }
});
</script>

<style scoped>
.map {
  height: 380px;
  width: 100%;
  border-radius: 8px;
  border: 1px solid var(--line);
}
</style>
