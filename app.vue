<template>
  <div>
    <header class="site-header">
      <div class="wrap">
        <h1>☀️ SunScout</h1>
        <p class="tagline">Winter sun score for home hunting — check the sun before you buy in winter.</p>
      </div>
    </header>
    <main class="wrap">
      <NuxtPage />
    </main>
    <footer class="wrap muted small" style="padding: 1.5rem 0 2rem">
      SunScout v0.1 · Sun positions are exact astronomical
      calculations; shading is an estimate — measure on site to confirm;
      driveway ice risk is an orientation proxy. Basemap © OpenStreetMap
      contributors. Category #daily-life-enhancement · AWS Amplify Your Ideas.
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
