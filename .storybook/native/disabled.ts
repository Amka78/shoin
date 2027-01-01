// EXPO_PUBLIC_STORYBOOK_ENABLED が true でないビルドでは、metro.config.js が
// `.storybook/**` の解決をこのモジュールへ差し替える。
// stories は通常のアプリでは実行されないが、Metro は app/app.tsx の静的な
// require("../.storybook/native") を辿ってしまい、storybook/test など
// Node 標準モジュールに依存するモジュールまでバンドルしてしまう。
const StorybookUIRoot = null

export default StorybookUIRoot
