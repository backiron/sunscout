<template>
  <div>
    <header class="site-header">
      <div class="wrap">
        <h1>☀️ SunScout</h1>
        <p class="tagline">冬季日照找房评分 —— 冬天买房，先看太阳。</p>
      </div>
    </header>
    <main class="wrap">
      <NuxtPage />
    </main>
    <footer class="wrap muted small" style="padding: 1.5rem 0 2rem">
      SunScout v0.1（骨架版）· 太阳位置为确定性天文计算；遮挡为估算值，以实测为准；
      车道结冰风险为朝向代理指标。底图 © OpenStreetMap 贡献者。
      参赛类别 #daily-life-enhancement · AWS Amplify Your Ideas。
    </footer>
  </div>
</template>

<style>
.site-header {
  background: #1a2b3c;
  color: #fff;
  padding: 1.25rem 0;
}
.site-header h1 { margin: 0; font-size: 1.6rem; }
.tagline { margin: 0.25rem 0 0; color: #b8c7d4; }
.wrap { max-width: 1080px; margin: 0 auto; padding: 0 1rem; }
main.wrap { padding-top: 1.25rem; }
</style>
