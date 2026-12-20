import { useElectrobunModal } from "@/hooks/useElectrobunModal"
import { useEffect, useRef } from "react"
import { Platform } from "react-native"

export type ViewerPageTurnDirection = "next" | "previous"

/**
 * ビューアのキーボードショートカットで実行するアクション群。
 * 未指定のアクション（任意コールバック）はキーが押されても何もしない。
 */
export type ViewerKeyboardShortcutActions = {
  onNavigate: (direction: ViewerPageTurnDirection) => void
  /** Home: 先頭ページへ */
  onGoToFirstPage?: () => void
  /** End: 最終ページへ */
  onGoToLastPage?: () => void
  /** m: メニュー（ヘッダー・ページ管理バー）の表示切替 */
  onToggleMenu?: () => void
  /** Esc: メニューを閉じる（開いている時のみ動作することを呼び出し側で保証する） */
  onCloseMenu?: () => void
  /** t: 目次（TOC）を開く */
  onOpenToc?: () => void
  /** f: 全画面切り替え */
  onToggleFullscreen?: () => void
  /** a: 注釈パネルの表示切替 */
  onToggleAnnotationPanel?: () => void
  /** b: しおり追加 */
  onAddBookmark?: () => void
  /** p: 自動ページ送りの ON/OFF 切替 */
  onToggleAutoPageTurning?: () => void
}

type UseViewerKeyboardShortcutsOptions = {
  /** マスタースイッチ。false ならリスナーを張らない */
  enabled?: boolean
  /** ページ送り系キー（←/→/Space/Home/End）だけを無効化する（注釈パネル表示中など） */
  navigationEnabled?: boolean
  pageDirection?: "left" | "right"
}

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  const tagName = target.tagName
  return (
    tagName === "INPUT" ||
    tagName === "TEXTAREA" ||
    tagName === "SELECT" ||
    target.isContentEditable
  )
}

/**
 * Web 標準の Fullscreen API で全画面表示をトグルする。
 * 対応していない環境（WKWebView 等）では requestFullscreen が無いため何もしない。
 */
export function toggleWebFullscreen(): void {
  if (typeof document === "undefined") {
    return
  }
  if (document.fullscreenElement) {
    document.exitFullscreen?.()
    return
  }
  document.documentElement.requestFullscreen?.()
}

/**
 * ビューアのキーボードショートカット（web / デスクトップ向け）。
 *
 * ページ方向（pageDirection）に合わせて矢印キーの意味を入れ替える。
 * - "right"（左開き・LTR）: ← で前のページ、→ で次のページ
 * - "left"（右開き・RTL）: ← で次のページ、→ で前のページ
 *
 * これはタップ操作（leftPage/rightPage のタップ領域）と同じ方向マッピング。
 * モーダル表示中・入力欄フォーカス中・修飾キー（Ctrl/Meta/Alt）併用時は
 * どのショートカットも実行しない。
 */
export function useViewerKeyboardShortcuts(
  actions: ViewerKeyboardShortcutActions,
  options: UseViewerKeyboardShortcutsOptions = {},
) {
  const { enabled = true, navigationEnabled = true, pageDirection = "left" } = options
  const modal = useElectrobunModal()

  // リスナーは enabled/pageDirection の変化時のみ張り直し、アクション群と
  // ページ送り可否は ref 経由で常に最新値を参照する（ページ送りのたびに
  // リスナーを作り直さない）。
  const actionsRef = useRef(actions)
  useEffect(() => {
    actionsRef.current = actions
  }, [actions])

  const navigationEnabledRef = useRef(navigationEnabled)
  useEffect(() => {
    navigationEnabledRef.current = navigationEnabled
  }, [navigationEnabled])

  const modalOpenRef = useRef(modal.currentModal !== null)
  useEffect(() => {
    modalOpenRef.current = modal.currentModal !== null
  }, [modal.currentModal])

  useEffect(() => {
    if (!enabled || Platform.OS !== "web" || typeof window === "undefined") {
      return undefined
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return
      }
      if (isEditableTarget(event.target)) {
        return
      }
      if (modalOpenRef.current) {
        return
      }

      const key = event.key.toLowerCase()
      const actionsCurrent = actionsRef.current

      if (navigationEnabledRef.current && (key === "arrowleft" || key === "arrowright")) {
        event.preventDefault()
        const isNext = pageDirection === "left" ? key === "arrowleft" : key === "arrowright"
        actionsCurrent.onNavigate(isNext ? "next" : "previous")
        return
      }
      if (navigationEnabledRef.current && (event.key === " " || key === "spacebar")) {
        event.preventDefault()
        actionsCurrent.onNavigate("next")
        return
      }
      if (navigationEnabledRef.current && event.key === "Home") {
        event.preventDefault()
        actionsCurrent.onGoToFirstPage?.()
        return
      }
      if (navigationEnabledRef.current && event.key === "End") {
        event.preventDefault()
        actionsCurrent.onGoToLastPage?.()
        return
      }

      if (key === "m") {
        event.preventDefault()
        actionsCurrent.onToggleMenu?.()
        return
      }
      if (event.key === "Escape") {
        event.preventDefault()
        actionsCurrent.onCloseMenu?.()
        return
      }
      if (key === "t") {
        event.preventDefault()
        actionsCurrent.onOpenToc?.()
        return
      }
      if (key === "f") {
        event.preventDefault()
        actionsCurrent.onToggleFullscreen?.()
        return
      }
      if (key === "a") {
        event.preventDefault()
        actionsCurrent.onToggleAnnotationPanel?.()
        return
      }
      if (key === "b") {
        event.preventDefault()
        actionsCurrent.onAddBookmark?.()
        return
      }
      if (key === "p") {
        event.preventDefault()
        actionsCurrent.onToggleAutoPageTurning?.()
        return
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [enabled, pageDirection])
}
