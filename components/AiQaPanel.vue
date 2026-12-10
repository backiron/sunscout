<!-- components/AiQaPanel.vue — AI 问答区：仅界面占位，未接入任何 LLM API -->
<template>
  <div class="card">
    <h2 style="margin-top: 0">AI Q&amp;A <span class="tag">Coming soon</span></h2>
    <p class="muted">
      Ask about this home's winter — for example, "Will the driveway ice over
      on a January morning?" or "When does the living room get sun?"
      Answers will use the sun data calculated on this page.
    </p>
    <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.75rem">
      <button
        v-for="q in examples"
        :key="q"
        @click="question = q"
      >
        {{ q }}
      </button>
    </div>
    <textarea
      v-model="question"
      rows="3"
      style="width: 100%"
      placeholder="Type your question…"
    />
    <div style="margin-top: 0.75rem; display: flex; gap: 0.75rem; align-items: center">
      <button class="primary" disabled>Ask (not connected yet)</button>
      <span class="muted small">
        Not connected yet: it needs an LLM API key, configured server-side at deploy time. This page collects and sends nothing.
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';

const question = ref('');
const examples = [
  'Will the driveway ice over on a January morning?',
  'When does the living room get winter sun?',
  'Which December days have the shortest daylight?',
];
</script>
