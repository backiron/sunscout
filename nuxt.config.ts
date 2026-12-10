// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-01-15',

  // 纯静态单页应用：太阳计算在浏览器本地完成，无服务端需求。
  // 静态导出可直接托管在 Amplify Basic（$0、无超额计费），
  // 评审期间无后端闲置暂停问题；登录/数据库是第二阶段才加的。
  ssr: false,
  nitro: {
    preset: 'static',
  },

  css: ['leaflet/dist/leaflet.css', '~/assets/css/main.css'],

  app: {
    head: {
      title: 'SunScout — Winter Sun Score for Home Hunting',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        {
          name: 'description',
          content:
            'A sun score tool for home buyers in Canadian winter cities: enter an address to get a winter sun score, shading, driveway ice risk, a monthly sunshine curve, and multi-listing comparison.',
        },
      ],
    },
  },

  devtools: { enabled: false },
});
