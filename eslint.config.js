/**
 * ESLint flat config（CI/CD P1-4，2026-12-17）
 *
 * 替代 scripts/check-undefined-refs.mjs 的静态把关，并且能力更全：
 *   · no-undef         —— 调用了不存在的标识符（2026-10-29 编辑待办保存失效事故的同一类）
 *   · import-x/named   —— import 了目标模块没导出的名字（删 export 忘删 import，整页模块加载失败）
 *   · import-x/no-unresolved —— import 路径拼错 / 文件不存在
 *   · import-x/default —— default import 的目标没有默认导出
 *   · no-unused-vars   —— 未使用变量/导入（args 不检查，避免旧回调签名大面积报错）
 *
 * 范围：public/js 的业务模块（vendor/ 是构建产物，排除）。小程序原生壳/管理后台各自构建链
 * 不在这里管（admin 有 React/Vite 自己的构建与 Playwright 测试）。
 * 浏览器全局由 `globals` 包提供（而不是手工白名单），避免漏掉新 API 时误报。
 */
import importX from 'eslint-plugin-import-x';
import globals from 'globals';

export default [
  {
    ignores: [
      'node_modules/**',
      'public/js/vendor/**',
      'android/**',
      'admin/**',
      'app-e2e/node_modules/**',
      'docs/**',
    ],
  },
  {
    files: ['public/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser },
    },
    plugins: { 'import-x': importX },
    settings: {
      // 解析相对路径 ESM（.js 扩展名）以及 bare specifier（node_modules）
      'import-x/resolver': { node: { extensions: ['.js'] } },
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', {
        args: 'none',
        caughtErrors: 'none',
        varsIgnorePattern: '^_',
      }],
      'import-x/no-unresolved': 'error',
      'import-x/named': 'error',
      'import-x/default': 'error',
    },
  },
];
