<!-- components/MonthlyChart.vue — 11 月–3 月逐月日照曲线（手绘 SVG，无图表依赖） -->
<template>
  <div class="card">
    <h2 style="margin-top: 0">Monthly sunshine curve (Nov–Mar)</h2>
    <svg viewBox="0 0 560 230" style="width: 100%; height: auto" role="img" aria-label="Monthly daylight hours and noon sun altitude">
      <!-- 网格线 -->
      <g v-for="h in [0, 4, 8, 12, 16]" :key="h">
        <line :x1="40" :x2="540" :y1="yForHours(h)" :y2="yForHours(h)" stroke="#eef2f5" />
        <text :x="34" :y="yForHours(h) + 4" text-anchor="end" font-size="11" fill="#5b6b7a">{{ h }}h</text>
      </g>
      <!-- 白昼时长柱 -->
      <g v-for="(p, i) in points" :key="p.label">
        <rect
          :x="60 + i * 100"
          :y="yForHours(p.daylightHours)"
          width="44"
          :height="190 - yForHours(p.daylightHours)"
          fill="#e8a13a"
          opacity="0.85"
          rx="3"
        />
        <text :x="82 + i * 100" :y="yForHours(p.daylightHours) - 6" text-anchor="middle" font-size="11" fill="#1a2b3c">
          {{ p.daylightHours.toFixed(1) }}h
        </text>
        <text :x="82 + i * 100" y="212" text-anchor="middle" font-size="12" fill="#1a2b3c">{{ p.label }}</text>
      </g>
      <!-- 正午高度角折线 -->
      <polyline
        :points="altitudeLine"
        fill="none"
        stroke="#1d6fb8"
        stroke-width="2"
      />
      <g v-for="(p, i) in points" :key="`a-${p.label}`">
        <circle :cx="82 + i * 100" :cy="yForAlt(p.noonAltitude)" r="4" fill="#1d6fb8" />
        <text :x="82 + i * 100" :y="yForAlt(p.noonAltitude) - 8" text-anchor="middle" font-size="11" fill="#1d6fb8">
          {{ p.noonAltitude.toFixed(0) }}°
        </text>
      </g>
    </svg>
    <p class="muted small">
      <span style="color: #e8a13a">■</span> Average daylight (hours)&nbsp;
      <span style="color: #1d6fb8">●</span> Average noon sun altitude (degrees)
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { MonthlyPoint } from '../lib/types';

const props = defineProps<{ points: MonthlyPoint[] }>();

// 纵轴：0–16 小时映射到 y=190（底）到 y=10（顶）
const yForHours = (h: number) => 190 - (h / 16) * 180;
// 正午高度角 0–70° 映射到同一纵轴
const yForAlt = (a: number) => 190 - (a / 70) * 180;

const altitudeLine = computed(() =>
  props.points
    .map((p, i) => `${82 + i * 100},${yForAlt(p.noonAltitude)}`)
    .join(' '),
);
</script>
