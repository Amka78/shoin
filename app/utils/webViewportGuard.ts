import { Platform } from "react-native"

const STYLE_ID = "web-viewport-guard"

/**
 * web でウィンドウレベルのスクロールを禁止する。
 *
 * ビューアは useWindowDimensions()（スクロールバー消費込みの innerWidth/innerHeight）
 * からアイテムサイズを決めるため、ウィンドウのスクロールバーが出現すると尺寸が
 * スクロールバー幅（15px）だけ変化し、再レイアウト → はみ出し再発 → スクロールバー
 * 反転、という全再描画のフィードバックループに入る（実機ログで約 700ms 周期の振動を確認）。
 * アプリのスクロールはすべて ScrollView / FlashList 内部で行うので、
 * ウィンドウレベルの overflow は不要。
 */
export function installWebViewportGuard() {
  if (Platform.OS !== "web" || typeof document === "undefined") return
  if (document.getElementById(STYLE_ID)) return

  const style = document.createElement("style")
  style.id = STYLE_ID
  style.textContent = "html, body, #root { height: 100%; overflow: hidden; }"
  document.head.appendChild(style)
}