<!-- components/CompareTable.vue — 多房源对比表（localStorage 持久化） -->
<template>
  <div class="card">
    <h2 style="margin-top: 0">房源对比</h2>
    <p v-if="listings.length === 0" class="muted">
      还没有保存的房源。调好一个位置后点「加入对比」，多看几套再横向比较。
    </p>
    <div v-else style="overflow-x: auto">
      <table style="width: 100%; border-collapse: collapse; font-size: 0.9rem">
        <thead>
          <tr style="text-align: left; border-bottom: 1px solid var(--line)">
            <th style="padding: 0.4rem">房源</th>
            <th style="padding: 0.4rem">总分</th>
            <th style="padding: 0.4rem">档位</th>
            <th style="padding: 0.4rem">日照</th>
            <th style="padding: 0.4rem">南向</th>
            <th style="padding: 0.4rem">遮挡</th>
            <th style="padding: 0.4rem">车道</th>
            <th style="padding: 0.4rem"></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="l in listings"
            :key="l.id"
            style="border-bottom: 1px solid var(--line)"
          >
            <td style="padding: 0.4rem">
              {{ l.label }}
              <div class="muted small">
                {{ l.lat.toFixed(4) }}, {{ l.lng.toFixed(4) }}
              </div>
            </td>
            <td style="padding: 0.4rem">
              <strong>{{ l.score?.total ?? '—' }}</strong>
            </td>
            <td style="padding: 0.4rem">{{ l.score?.grade ?? '—' }}</td>
            <td style="padding: 0.4rem">{{ l.score?.components.daylight.value ?? '—' }}</td>
            <td style="padding: 0.4rem">{{ l.score?.components.south.value ?? '—' }}</td>
            <td style="padding: 0.4rem">{{ l.score?.components.shading.value ?? '—' }}</td>
            <td style="padding: 0.4rem">{{ l.score?.components.driveway.value ?? '—' }}</td>
            <td style="padding: 0.4rem">
              <button @click="emit('remove', l.id)">移除</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Listing } from '../lib/types';

defineProps<{ listings: Listing[] }>();
const emit = defineEmits<{ (e: 'remove', id: string): void }>();
</script>
