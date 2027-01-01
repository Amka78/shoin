// Node 標準モジュール `tty` の最小シム。
// storybook/internal/instrumenter が同梱する tinyrainbow が、色付け可否の判定に
// require("tty").isatty(1) を使う。Hermes には Node 標準モジュールが無いため、
// Storybook を有効にしたネイティブバンドルでは metro.config.js がこのシムへ解決する。
module.exports = {
  isatty: () => false,
}
