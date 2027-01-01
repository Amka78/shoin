// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require("expo/metro-config")
const fs = require("fs")
const path = require("path")

// USE_EXPO_GO=true のとき、通常の解決パスに対して隣接する .expo.{ext} ファイルを
// 優先的に使用する。expo-dev-client に依存するネイティブモジュールを
// Expo Go 互換の実装に差し替えるために利用する。
const USE_EXPO_GO = process.env.USE_EXPO_GO === "true"

// Storybook の stories は通常のアプリ／デバッグビルドでは実行されないが、
// app/app.tsx の静的な require("../.storybook/native") を Metro が辿るため、
// storybook/test など Node 標準モジュール（tty）に依存するモジュールまで
// バンドルされ、ネイティブのバンドルが失敗する。
// EXPO_PUBLIC_STORYBOOK_ENABLED=true（bun run storybook-native）のときだけ実体を解決する。
const STORYBOOK_ENABLED = process.env.EXPO_PUBLIC_STORYBOOK_ENABLED === "true"
const STORYBOOK_DIR = path.join(__dirname, ".storybook") + path.sep
const STORYBOOK_DISABLED_STUB = path.join(__dirname, ".storybook/native/disabled.ts")

// Storybook を有効にしたときだけ、Node 標準モジュールを最小シムへ解決する。
// storybook/internal/instrumenter（stories の storybook/test 経由で同梱）は
// tinyrainbow が require("tty") するため、Hermes ではそのまま解決できない。
const STORYBOOK_NODE_SHIMS = {
  tty: path.join(__dirname, ".storybook/native/shims/tty.js"),
  os: path.join(__dirname, ".storybook/native/shims/os.js"),
}

const axiosBrowserEntry = path.resolve(__dirname, "node_modules/axios/dist/browser/axios.cjs")
const EXPO_VARIANT_SOURCE_EXTS = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"])

function isExistingFile(filePath) {
  return fs.existsSync(filePath) && fs.lstatSync(filePath).isFile()
}

function getExpoVariantPath(resolvedPath) {
  if (!path.isAbsolute(resolvedPath)) {
    return null
  }

  const ext = path.extname(resolvedPath)
  if (!EXPO_VARIANT_SOURCE_EXTS.has(ext)) {
    return null
  }

  const base = resolvedPath.slice(0, -ext.length)
  // 既に .expo. バリアント自身でなければ確認する（無限ループ防止）
  if (base.endsWith(".expo")) {
    return null
  }

  return `${base}.expo${ext}`
}

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname)

config.transformer.getTransformOptions = async () => ({
  transform: {
    experimentalImportSupport: false,
    inlineRequires: true,
  },
})

config.resolver.sourceExts = [...config.resolver.sourceExts, "mjs", "cjs"]
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules || {}),
  axios: axiosBrowserEntry,
}

const defaultResolveRequest = config.resolver.resolveRequest

function resolveRequestWithDefaults(context, moduleName, platform) {
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform)
  }
  return context.resolveRequest(context, moduleName, platform)
}

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    moduleName === "axios" ||
    moduleName === "axios/dist/node/axios.cjs" ||
    moduleName === "axios/dist/node/axios"
  ) {
    return {
      type: "sourceFile",
      filePath: axiosBrowserEntry,
    }
  }

  // Storybook 有効時のネイティブビルドだけ、Node 標準モジュールをシムへ差し替える
  // （解決前に返す必要がある: Metro は未解決の tty をエラーにするため）
  if (STORYBOOK_ENABLED && platform !== "web" && STORYBOOK_NODE_SHIMS[moduleName]) {
    return { type: "sourceFile", filePath: STORYBOOK_NODE_SHIMS[moduleName] }
  }

  const resolved = resolveRequestWithDefaults(context, moduleName, platform)

  // Storybook を無効にしたビルドでは stories 一式をスタブへ差し替える
  // （stories は実行されないので、バンドルから外しても動作に影響しない）。
  if (
    !STORYBOOK_ENABLED &&
    resolved &&
    resolved.type === "sourceFile" &&
    resolved.filePath.startsWith(STORYBOOK_DIR)
  ) {
    return { type: "sourceFile", filePath: STORYBOOK_DISABLED_STUB }
  }

  return resolved
}

// pdfjs-dist は npm から削除し、CDN 経由でロードするため特別な設定は不要

// USE_EXPO_GO=true のとき .expo.{ext} バリアントを優先して解決する
if (USE_EXPO_GO) {
  const prevResolveRequest = config.resolver.resolveRequest
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    // まず通常の解決を試みる
    let resolved
    try {
      resolved = prevResolveRequest
        ? prevResolveRequest(context, moduleName, platform)
        : context.resolveRequest(context, moduleName, platform)
    } catch (err) {
      throw err
    }

    // sourceFile に解決された場合のみ .expo. バリアントを探す
    if (resolved && resolved.type === "sourceFile") {
      const resolvedPath = resolved.filePath
      const expoVariant = getExpoVariantPath(resolvedPath)
      if (expoVariant && isExistingFile(expoVariant)) {
        return { type: "sourceFile", filePath: expoVariant }
      }
    }

    return resolved
  }
}

module.exports = config
module.exports.__internals = { getExpoVariantPath, isExistingFile }
