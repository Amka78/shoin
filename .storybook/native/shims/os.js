// Node 標準モジュール `os` の最小シム。
// storybook/dist/test が同梱する supports-color が、Windows 判定に release() を使う。
module.exports = {
  release: () => "0.0.0",
}
