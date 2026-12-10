<!-- components/AiQaPanel.vue — AI 问答区：仅界面占位，未接入任何 LLM API -->
<template>
  <div class="card">
    <h2 style="margin-top: 0">AI 问答 <span class="tag">即将推出</span></h2>
    <p class="muted">
      问这套房子的冬天：比如“一月早上的车道会结冰吗？”“客厅几点能晒到太阳？”
      回答会结合本页算出的日照数据。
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
      placeholder="输入你的问题……"
    />
    <div style="margin-top: 0.75rem; display: flex; gap: 0.75rem; align-items: center">
      <button class="primary" disabled>提问（未接入）</button>
      <span class="muted small">
        尚未接入：需要 LLM API key，部署时在服务端配置；本页不收集、不发送任何内容。
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';

const question = ref('');
const examples = [
  '一月早上的车道会结冰吗？',
  '这房冬天客厅几点能晒到太阳？',
  '12 月哪几天日照最短？',
];
</script>
