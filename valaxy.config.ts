import type { UserThemeConfig } from 'valaxy-theme-yun'
import { defineValaxyConfig } from 'valaxy'
import { addonLightGallery } from 'valaxy-addon-lightgallery'
import { addonTwikoo } from 'valaxy-addon-twikoo'

// add icons what you will need
const safelist = [
  'i-ri-home-line',
  'i-ri-home-4-line',
  'i-ri-article-line',
  'i-ri-quill-pen-line',
  'i-ri-newspaper-line',
  'i-ri-book-2-line',
  'i-ri-mind-map',
  'i-ri-music-2-line',
  'i-ri-gallery-view',
  'i-ri-gallery-line',
  'i-ri-link',
  'i-ri-user-line',
  'i-ri-code-s-slash-line',
  'i-ri-code-box-line',
  'i-ri-genderless-line',
  'i-ri-group-line',
  'i-ri-women-line',
  'i-ri-heart-line',
  'i-ri-earth-line',
  'i-ri-qq-line',
  'i-ri-wechat-pay-line',
  'i-ri-alipay-line',
]

/**
 * User Config
 */
export default defineValaxyConfig<UserThemeConfig>({
  // site config see site.config.ts

  theme: 'yun',

  hooks: {
    'vue-router:beforeWriteFiles'(root) {
      // Valaxy 0.28.11 会再次编码一级子路由，先还原 vue-router 已编码的这一层。
      for (const route of root.children) {
        for (const child of route.children)
          child.path = decodeURI(child.path)
      }
    },
  },

  themeConfig: {
    // 'nimbo'（默认）或 'strato'
    type: 'nimbo',
    banner: {
      enable: true,
      title: '温铮的小站',
    },

    nav: [
      {
        text: '博客',
        link: '/posts/',
        icon: 'i-ri-article-line',
      },
      {
        text: '随笔',
        link: '/essays/',
        icon: 'i-ri-quill-pen-line',
      },
      {
        text: '新鲜事',
        link: '/fresh/',
        icon: 'i-ri-newspaper-line',
      },
      {
        text: '书架',
        link: '/books/',
        icon: 'i-ri-book-2-line',
      },
      {
        text: '星图',
        link: '/graph/',
        icon: 'i-ri-mind-map',
      },
      // 音乐馆暂时下线，恢复时取消注释（pages 卡片与 App.vue 的 GlobalMusicBox 同理）
      // {
      //   text: '音乐',
      //   link: '/music/',
      //   icon: 'i-ri-music-2-line',
      // },
      {
        text: '项目',
        link: '/projects/',
        icon: 'i-ri-code-box-line',
      },
      {
        text: '相册',
        link: '/albums/',
        icon: 'i-ri-gallery-line',
      },
      {
        text: '友链',
        link: '/links/',
        icon: 'i-ri-genderless-line',
      },
      {
        text: '留言板',
        link: '/world/',
        icon: 'i-ri-earth-line',
      },
      {
        text: '关于我',
        link: '/about/',
        icon: 'i-ri-user-line',
      }
    ],

    pages: [
      // {
      //   name: '关于我',
      //   url: '/about/',
      //   icon: 'i-ri-user-line',
      //   color: '#6B8DE3',
      // },
      {
        name: '随笔',
        url: '/essays/',
        icon: 'i-ri-quill-pen-line',
        color: '#E6A23C',
      },
      {
        name: '新鲜事',
        url: '/fresh/',
        icon: 'i-ri-newspaper-line',
        color: '#F56C6C',
      },
      {
        name: '书架',
        url: '/books/',
        icon: 'i-ri-book-2-line',
        color: '#B0793A',
      },
      {
        name: '星图',
        url: '/graph/',
        icon: 'i-ri-mind-map',
        color: '#8B7BE0',
      },
      // {
      //   name: '音乐',
      //   url: '/music/',
      //   icon: 'i-ri-music-2-line',
      //   color: '#D2694A',
      // },
      {
        name: '项目',
        url: '/projects/',
        icon: 'i-ri-code-box-line',
        color: '#6B8DE3',
      },
      {
        name: '相册',
        url: '/albums/',
        icon: 'i-ri-gallery-line',
        color: '#67c23a',
      },
      // {
      //   name: '友链',
      //   url: '/links/',
      //   icon: 'i-ri-genderless-line',
      //   color: 'dodgerblue',
      // },
      // {
      //   name: '留言板',
      //   url: '/world/',
      //   icon: 'i-ri-earth-line',
      //   color: '#E74C3C',
      // },
    ],

    footer: {
      since: 2022,
      beian: {
        enable: false,
        icp: '苏ICP备17038157号',
        police: '苏公网安备xxxxxx号',
      },
    },
  },

  unocss: { safelist },
  
  markdown: {
    // default material-theme-palenight
    // theme: 'material-theme-palenight',
    theme: {
      // light: 'material-theme-lighter',
      light: 'github-light',
      // dark: 'material-theme-darker',
      dark: 'github-dark',
    },

    blocks: {
      tip: {
        icon: 'i-carbon-thumbs-up',
        text: '提示',
        // langs: {
        //   'zh-CN': '提示',
        // },
      },
      warning: {
        icon: 'i-carbon-warning-alt',
        text: '注意',
      },
      danger: {
        icon: 'i-carbon-warning',
        text: '警告',
      },
      info: {
        text: 'información',
      },
    },

    codeTransformers: [
      // We use `[!code` in demo to prevent transformation, here we revert it back.
      {
        postprocess(code) {
          return code.replace(/\[!!code/g, '[!code')
        },
      },
    ],

    config(md) {
      // md.use(xxx)
    }
  },
  addons: [
    addonLightGallery(),
    addonTwikoo({
      // Twikoo 后端：Netlify Functions + MongoDB Atlas（免费 M0）
      // 2026-11-29：CloudBase 环境到期释放后迁移至此。
      //   - Netlify 站点：alive-twikoo（源码在 ~/doc/twikoo-netlify，官方 twikoo-netlify 模板）
      //   - 数据库：Atlas 集群 twikoo（AWS Tokyo），连接串存 Netlify 环境变量 MONGODB_URI
      //   - 改后端配置后需重新 netlify deploy 才生效
      envId: 'https://alive-twikoo.netlify.app/.netlify/functions/twikoo',
    }),
  ],
})
