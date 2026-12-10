<!-- components/ScoreCard.vue — 冬季日照总分与四项分项 -->
<template>
  <div class="card">
    <h2 style="margin-top: 0">Winter sun score</h2>
    <template v-if="score">
      <div style="display: flex; align-items: baseline; gap: 1rem">
        <span class="total">{{ score.total }}</span>
        <span class="grade" :class="gradeClass">{{ score.grade }}</span>
        <span class="muted">/ 100</span>
      </div>
      <div
        v-for="(c, key) in score.components"
        :key="key"
        style="margin-top: 0.75rem"
      >
        <div style="display: flex; justify-content: space-between">
          <span>
            {{ componentNames[key] }}
            <span v-if="c.estimated" class="tag est">Estimate</span>
          </span>
          <span
            ><strong>{{ c.value }}</strong>
            <span class="muted">(weight {{ Math.round(c.weight * 100) }}%)</span></span
          >
        </div>
        <div class="bar">
          <div
            class="bar-fill"
            :style="{ width: `${c.value}%`, background: barColor(c.value) }"
          />
        </div>
        <div class="muted small">{{ c.note }}</div>
      </div>
      <p class="muted small" style="margin-top: 1rem">
        Average winter daylight {{ score.avgWinterDaylightHours.toFixed(1) }} hours ·
        average noon sun altitude {{ score.avgWinterNoonAltitude.toFixed(1) }}°
      </p>
      <div style="margin-top: 1rem">
        <h3 style="margin: 0 0 0.5rem">Why this score</h3>
        <ul class="small" style="margin: 0; padding-left: 1.1rem">
          <li v-for="e in explanations" :key="e.key">
            <strong>{{ componentNames[e.key] }}:</strong> {{ e.text }}
          </li>
        </ul>
      </div>
      <div v-if="whatIf.length" style="margin-top: 1rem">
        <h3 style="margin: 0 0 0.5rem">How much higher with another house</h3>
        <ul class="small" style="margin: 0; padding-left: 1.1rem">
          <li v-for="o in whatIf" :key="o.change">
            If {{ o.change }}: <strong>{{ o.newTotal }} (+{{ o.gain }})</strong>
          </li>
        </ul>
      </div>
      <p v-if="score.estimatedFlags.length" class="small" style="color: var(--warn)">
        Estimate notes: {{ score.estimatedFlags.join('; ') }}.
      </p>
    </template>
    <p v-else class="muted">Enter valid coordinates (latitude −90–90, longitude −180–180).</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { explainScore, whatIfImprovements } from '../lib/score';
import type { LocationInput, ScoreResult } from '../lib/types';

const props = defineProps<{
  score: ScoreResult | null;
  input: LocationInput;
  year: number;
}>();

const explanations = computed(() =>
  props.score ? explainScore(props.input, props.score) : [],
);

const whatIf = computed(() =>
  props.score
    ? whatIfImprovements(props.input, props.year, props.score.total)
    : [],
);

const componentNames: Record<keyof ScoreResult['components'], string> = {
  daylight: 'Daylight hours',
  south: 'South-facing gain',
  shading: 'Shading',
  driveway: 'Driveway',
};

const gradeClass = computed(() => {
  if (!props.score) return '';
  return {
    Excellent: 'good',
    Good: 'good',
    Fair: 'warn',
    Poor: 'bad',
  }[props.score.grade];
});

function barColor(v: number): string {
  if (v >= 70) return '#2e7d4f';
  if (v >= 45) return '#e8a13a';
  return '#b3372f';
}
</script>

<style scoped>
.total { font-size: 3rem; font-weight: 700; line-height: 1; }
.grade { font-size: 1.25rem; font-weight: 700; }
.grade.good { color: var(--good); }
.grade.warn { color: var(--warn); }
.grade.bad { color: var(--bad); }
.bar {
  height: 8px;
  background: #eef2f5;
  border-radius: 999px;
  overflow: hidden;
  margin: 0.25rem 0;
}
.bar-fill { height: 100%; border-radius: 999px; }
</style>
