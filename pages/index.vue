<!-- pages/index.vue — SunScout 主页 -->
<template>
  <div>
    <div class="grid">
      <section class="card">
        <h2 style="margin-top: 0">位置与条件</h2>
        <div style="margin-bottom: 0.75rem">
          <label for="address">输入地址查找（Nominatim 免费地理编码）</label>
          <div style="display: flex; gap: 0.5rem">
            <input
              id="address"
              v-model="addressQuery"
              placeholder="例：121 Wolf Hollow Terrace SE, Calgary"
              style="flex: 1"
              @keyup.enter="searchAddress"
            />
            <button :disabled="geocodeStatus === 'loading' || !addressQuery.trim()" @click="searchAddress">
              查找地址
            </button>
          </div>
          <p v-if="geocodeMessage" class="small" style="margin: 0.4rem 0 0" :style="geocodeStatus === 'not-found' || geocodeStatus === 'error' ? 'color: var(--warn)' : ''">
            {{ geocodeMessage }}
          </p>
          <p class="muted small" style="margin: 0.4rem 0 0">
            新社区门牌号常不在地图里，查不到时只写街道名 + 城市，或直接在地图上落点。
          </p>
        </div>
        <div style="margin-bottom: 0.75rem">
          <label>预设城市</label>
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
          <label for="label">房源标签</label>
          <input id="label" v-model="label" style="width: 100%" />
        </div>
        <div style="display: flex; gap: 0.75rem; margin-bottom: 0.75rem">
          <div style="flex: 1">
            <label for="lat">纬度（北纬为正）</label>
            <input id="lat" v-model.number="lat" type="number" step="0.0001" style="width: 100%" />
          </div>
          <div style="flex: 1">
            <label for="lng">经度（东经为正，西经为负）</label>
            <input id="lng" v-model.number="lng" type="number" step="0.0001" style="width: 100%" />
          </div>
        </div>
        <div style="display: flex; gap: 0.75rem; margin-bottom: 0.75rem">
          <div style="flex: 1">
            <label for="obstruction">南向遮挡（估算）</label>
            <select id="obstruction" v-model="obstruction" style="width: 100%">
              <option v-for="(text, value) in OBSTRUCTION_LABELS" :key="value" :value="value">
                {{ text }}
              </option>
            </select>
          </div>
          <div style="flex: 1">
            <label for="driveway">车道朝向</label>
            <select id="driveway" v-model="driveway" style="width: 100%">
              <option v-for="(text, value) in DRIVEWAY_LABELS" :key="value" :value="value">
                {{ text }}
              </option>
            </select>
          </div>
        </div>
        <details style="margin-bottom: 0.75rem">
          <summary class="small">实测遮挡角（可选，填了优先用实测值）</summary>
          <div style="display: flex; gap: 0.75rem; margin-top: 0.5rem">
            <div style="flex: 1">
              <label>东南（°）</label>
              <input v-model.number="obstructionSoutheast" type="number" min="0" max="90" placeholder="留空=用程度" style="width: 100%" />
            </div>
            <div style="flex: 1">
              <label>正南（°）</label>
              <input v-model.number="obstructionSouth" type="number" min="0" max="90" placeholder="留空=用程度" style="width: 100%" />
            </div>
            <div style="flex: 1">
              <label>西南（°）</label>
              <input v-model.number="obstructionSouthwest" type="number" min="0" max="90" placeholder="留空=用程度" style="width: 100%" />
            </div>
          </div>
          <p class="muted small">
            遮挡角 = 南方邻屋/树木顶部相对地平线的仰角；冬季太阳正午高度在卡尔加里约 15°，
            25° 以上的南向遮挡基本挡掉全部冬季直射阳光。
          </p>
        </details>
        <div style="margin-bottom: 0.75rem">
          <label>南向遮挡（估算）</label>
          <div style="display: flex; gap: 0.5rem; align-items: center">
            <button
              :disabled="osmStatus === 'loading' || !score"
              @click="applyOsmShading"
            >
              用 OSM 建筑数据估算遮挡
            </button>
            <button
              v-if="osmStatus === 'done'"
              @click="clearOsmShading"
            >
              清除 OSM 估算
            </button>
          </div>
          <p v-if="osmMessage" class="small" style="margin: 0.4rem 0 0" :style="osmStatus === 'error' ? 'color: var(--warn)' : ''">
            {{ osmMessage }}
          </p>
          <p class="muted small" style="margin: 0.4rem 0 0">
            OSM 只有建筑轮廓与高度，没有树木；有大树遮挡时请再填下面的实测角。
          </p>
        </div>
        <div style="margin-bottom: 0.75rem">
          <label for="date">查看日期（太阳路径）</label>
          <input id="date" v-model="selectedDate" type="date" style="width: 100%" />
        </div>
        <div v-if="sunTimes" class="small">
          当日：
          <span v-if="sunTimes.sunrise">日出 {{ fmtTime(sunTimes.sunrise) }} · </span>
          <span v-if="sunTimes.sunset">日落 {{ fmtTime(sunTimes.sunset) }} · </span>
          正午 {{ fmtTime(sunTimes.solarNoon) }} ·
          白昼 {{ ((sunTimes.dayLengthMinutes ?? 0) / 60).toFixed(1) }} 小时
          <span v-if="!sunTimes.sunrise">(极昼/极夜)</span>
        </div>
        <div style="margin-top: 1rem; display: flex; gap: 0.5rem; flex-wrap: wrap">
          <button class="primary" :disabled="!score" @click="addListing">
            加入对比
          </button>
          <button @click="loadSamples">
            载入 5 套卡尔加里实测样本
          </button>
        </div>
      </section>

      <ScoreCard :score="score" :input="input" :year="WINTER_YEAR" />
    </div>

    <div class="grid" style="margin-top: 1.25rem">
      <div class="card">
        <h2 style="margin-top: 0">地图与太阳路径</h2>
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
      <h2 style="margin-top: 0">这个分数怎么算的</h2>
      <ul class="small">
        <li><strong>日照时长（40%）</strong>：12–2 月平均白昼时长 / 12 小时。确定性天文计算。</li>
        <li><strong>南向得热（30%）</strong>：冬季有效日照中、太阳处于南向天空且高于遮挡角的时间占比（按高度加权）。</li>
        <li><strong>遮挡（20%）</strong>：南向三扇区平均遮挡角换算；无实测时用自报程度估算（无 0° / 轻微 6° / 中度 14° / 严重 24°）。点「用 OSM 建筑数据估算遮挡」可用周围建筑的高度与距离算出三扇区遮挡角（仍为估算，树木不在数据里）。</li>
        <li><strong>车道（10%）</strong>：朝向代理指标——朝南 100、东南/西南 90、东/西 60、东北/西北 40、朝北 25。</li>
        <li><strong>地址查找</strong>：Nominatim 免费地理编码（OpenStreetMap 数据）。新社区门牌号常不在地图里，结果会明标是门牌号级、街道级还是社区级。</li>
      </ul>
      <p class="muted small">
        档位：≥80 优秀 · 60–79 良好 · 40–59 一般 · &lt;40 较差。
        遮挡与车道项为估算/代理指标，仅供参考，不构成购房建议。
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
