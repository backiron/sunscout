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
      title: 'SunScout — 冬季日照找房评分',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        {
          name: 'description',
          content:
            '给加拿大冬季城市买房人用的日照评分工具：输入地址，算冬季日照评分、遮挡、车道结冰风险，分月日照曲线，多房源对比。',
        },
      ],
    },
  },

  devtools: { enabled: false },
});
