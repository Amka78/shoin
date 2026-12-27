import { useElectrobunModal } from "@/hooks/useElectrobunModal"
import { logger } from "@/utils/logger"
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
 * event.key の正規化。
 *
 * Windows の IME 制御下（WebView2 等）では最初の keydown の event.key が
 * "Unidentified" / "Dead" / "Process" になることがあり、OS のキーリピート以降に
 * 初めて本来の値が届く。そのため素早く押すと反応せず、長押ししていると動く
 * ように見える。こうした場合に物理キーを表す event.code（レイアウト非依存で、
 * 矢印は常に "ArrowLeft" 等）へフォールバックし、1 回目の押下から効くようにする。
 */
const normalizeKey = (event: KeyboardEvent): string => {
  const key = event.key
  if (key && key !== "Unidentified" && key !== "Dead" && key !== "Process") {
    return key
  }
  return event.code || key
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

  // modalfy 3.7.0 は最後のモーダルを閉じた後、currentModal を null ではなく
  // undefined にする（空スタックの .slice(-1)[0]?.name = undefined）。
  // "!= null"（null も undefined も不活性扱い）で判定しないと、一度でも
  // モーダルを開いて閉じたセッションで「モーダル表示中」が永続し、
  // 以降すべてのショートカットがブロックされる。
  const modalOpenRef = useRef(modal.currentModal != null)
  useEffect(() => {
    modalOpenRef.current = modal.currentModal != null
  }, [modal.currentModal])

  useEffect(() => {
    if (!enabled || Platform.OS !== "web" || typeof window === "undefined") {
      return undefined
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const rawKey = event.key
      const normalizedKey = normalizeKey(event)
      const key = normalizedKey.toLowerCase()
      // TEMP DIAGNOSTIC: 矢印キーが効かない原因調査用。すべての keydown を
      // ガードより先に記録し、「リスナーに届いていない」のか「ガードで
      // 弾かれている」のかを区別する。確認後に削除予定。
      logger.debug("[viewer-keys] keydown", {
        key: rawKey,
        code: event.code,
        repeat: event.repeat,
        isComposing: event.isComposing,
        normalized: key,
        editableTarget: isEditableTarget(event.target),
        modifier: {
          meta: event.metaKey,
          ctrl: event.ctrlKey,
          alt: event.altKey,
        },
        modalOpen: modalOpenRef.current,
      })

      if (event.metaKey || event.ctrlKey || event.altKey) {
        return
      }
      if (isEditableTarget(event.target)) {
        return
      }
      if (modalOpenRef.current) {
        return
      }

      const actionsCurrent = actionsRef.current

      if (navigationEnabledRef.current && (key === "arrowleft" || key === "arrowright")) {
        event.preventDefault()
        const isNext = pageDirection === "left" ? key === "arrowleft" : key === "arrowright"
        actionsCurrent.onNavigate(isNext ? "next" : "previous")
        return
      }
      if (navigationEnabledRef.current && (key === " " || key === "spacebar" || key === "space")) {
        event.preventDefault()
        actionsCurrent.onNavigate("next")
        return
      }
      if (navigationEnabledRef.current && key === "home") {
        event.preventDefault()
        actionsCurrent.onGoToFirstPage?.()
        return
      }
      if (navigationEnabledRef.current && key === "end") {
        event.preventDefault()
        actionsCurrent.onGoToLastPage?.()
        return
      }

      if (key === "m") {
        event.preventDefault()
        actionsCurrent.onToggleMenu?.()
        return
      }
      if (key === "escape") {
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
