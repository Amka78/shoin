import { Image, type ImageProps } from "@/components"
import { logger } from "@/utils/logger"
import { useEffect, useRef, useState } from "react"
import { useWindowDimensions } from "react-native"

export type BookImageProps = ImageProps & {
  availableWidth?: number
  availableHeight?: number
  /**
   * リトライ時に認証ヘッダーを取り直した source を返す。
   * Digest の nonce 期限切れ（画像 fetch の 401 連発）は expo-image の onError では
   * 検出できないため、リトライバーストの初回（renegotiate=true）で challenge を
   * 取り直してから呼ばれる。
   */
  refreshSource?: (
    uri: string,
    renegotiate?: boolean,
  ) => Promise<ImageProps["source"] | null> | ImageProps["source"] | null
}

// ページ画像の fetch（web では expo-image の fetch → blob → objectURL パイプライン）は
// 1 回きりでリトライが無い。初回変換の遅延や一時的なネットワーク失敗で onError に
// なると、同一 URI では再フェッチされず白のまま残る。onError 時に指数バックオフで
// 再マウント（＝再フェッチ）させる。
const MAX_IMAGE_RETRY_ATTEMPTS = 3
const IMAGE_RETRY_DELAYS_MS = [1000, 2000, 4000]
const LAST_IMAGE_RETRY_DELAY_MS = IMAGE_RETRY_DELAYS_MS.at(-1) ?? 4000

type ImageDimension = { width: number; height: number }

const getContainedDimension = (
  sourceDimension: ImageDimension,
  windowDimension: { width: number; height: number },
) => {
  let imageHeight = sourceDimension.height
  let imageWidth = sourceDimension.width

  if (windowDimension.height < imageHeight) {
    imageWidth = (imageWidth * windowDimension.height) / imageHeight
    imageHeight = windowDimension.height
  }

  if (imageWidth > windowDimension.width) {
    imageHeight = (imageHeight * windowDimension.width) / imageWidth
    imageWidth = windowDimension.width
  }

  return { height: imageHeight, width: imageWidth }
}

const getSourceUri = (source: ImageProps["source"]): string | undefined => {
  if (typeof source === "object" && source !== null && "uri" in source) {
    return (source as { uri?: string | null }).uri ?? undefined
  }
  if (typeof source === "string") {
    return source
  }
  return undefined
}

// React Compiler auto-memoizes this component.
// Source stabilization: expo-image won't re-trigger its fade animation when the
// parent passes a new source object with the same URI (e.g. auth headers object
// recreated on every render). Keep the previous object until the URI changes.
export function BookPage(props: BookImageProps) {
  const [sourceDimension, setSourceDimension] = useState<ImageDimension>()
  const [retryToken, setRetryToken] = useState(0)
  const [retrySource, setRetrySource] = useState<ImageProps["source"]>()
  const retryAttemptRef = useRef(0)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { width: windowWidth, height: windowHeight } = useWindowDimensions()
  const viewportWidth = props.availableWidth ?? windowWidth
  const viewportHeight = props.availableHeight ?? windowHeight

  const sourceUri = getSourceUri(props.source)

  const clearRetryTimer = () => {
    if (retryTimerRef.current != null) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
  }

  // URI（ページ）が変わったらリトライ状態をリセットする。タイマー実行前に別ページへ
  // 差し替えられた場合（FlashList のリサイクル等）に古いページの再フェッチを防ぐ。
  // clearRetryTimer は render ごとに作り直される（ref のみ使用）ため deps には含めない。
  // biome-ignore lint/correctness/useExhaustiveDependencies: sourceUri 変更時のみ走らせたい
  useEffect(() => {
    retryAttemptRef.current = 0
    clearRetryTimer()
    setRetryToken(0)
    setRetrySource(undefined)
    return clearRetryTimer
  }, [sourceUri])

  // TEMP DIAGNOSTIC: webp 表示時の画像再読み込みループ特定用。確認後に削除予定。
  useEffect(() => {
    const uriTail = sourceUri?.slice(-44)
    logger.debug("[webp-diag] BookPage mount", { uriTail })
    return () => {
      logger.debug("[webp-diag] BookPage unmount", { uriTail })
    }
  }, [sourceUri])

  // Adjust state during render (React's documented pattern): when the URI is
  // unchanged, keep the previous source object so expo-image skips its
  // loading transition.
  const [stableSource, setStableSource] = useState(props.source)
  if (getSourceUri(stableSource) !== sourceUri) {
    setStableSource(props.source)
  }

  // リトライで取り直した source（新しい認証ヘッダー）は、URI が一致する間だけ使う。
  // 待機中に別ページへ差し替わった場合（URI 変更 effect より先に解決した時など）に
  // 古いページの source を描画しないためのガード。
  const effectiveSource =
    retrySource && getSourceUri(retrySource) === sourceUri ? retrySource : stableSource

  const dimension = sourceDimension
    ? getContainedDimension(sourceDimension, {
        width: viewportWidth,
        height: viewportHeight,
      })
    : {
        width: viewportWidth,
        height: viewportHeight,
      }

  const handleImageError: ImageProps["onError"] = (event) => {
    if (props.onError) {
      props.onError(event)
    }

    const attempt = retryAttemptRef.current
    if (attempt >= MAX_IMAGE_RETRY_ATTEMPTS) {
      return
    }

    retryAttemptRef.current = attempt + 1
    const delay = IMAGE_RETRY_DELAYS_MS[attempt] ?? LAST_IMAGE_RETRY_DELAY_MS
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null
      if (!props.refreshSource) {
        // key を変えて expo-image を再マウントすると、同一 URI でも fetch が走り直す
        setRetryToken((current) => current + 1)
        return
      }
      if (!sourceUri) {
        setRetryToken((current) => current + 1)
        return
      }
      // リトライバーストの初回（attempt === 0）は Digest nonce の期限切れ 401 に
      // 備えて challenge を取り直してから、新しいヘッダーで再フェッチする。
      // expo-image の onError には HTTP ステータスが含まれないためエラー種別で
      // 分岐せず、一時的な失敗でも再交渉する（成功時は新しい nonce を得るだけ）。
      void (async () => {
        const refreshed = await props.refreshSource?.(sourceUri, attempt === 0)
        // 待機中に FlashList が別ページへ差し替えた場合は、取り直し結果を破棄する
        if (getSourceUri(props.source) !== sourceUri) {
          return
        }
        if (refreshed) {
          setRetrySource(refreshed)
        }
        setRetryToken((current) => current + 1)
      })()
    }, delay)
  }

  return (
    <Image
      key={retryToken}
      source={effectiveSource}
      style={dimension}
      contentFit={"contain"}
      pointerEvents="none"
      // web の expo-image はフェード（cross-dissolve）用の状態機械を持ち、FlashList が
      // 同じインスタンスを別ページに差し替えた際に、読み込み完了後でも退場用クラス
      // （opacity: 0）が残ってページが透明のまま表示されなくなる。ページ画像は
      // フェードさせる必要がないため遷移を無効化し、常に不透明で描画する。
      transition={null}
      onError={handleImageError}
      onLoad={(e) => {
        // TEMP DIAGNOSTIC: webp 表示時の画像再読み込みループ特定用。確認後に削除予定。
        logger.debug("[webp-diag] BookPage onLoad", {
          uriTail: sourceUri?.slice(-44),
          w: e?.source?.width,
          h: e?.source?.height,
        })
        if (!e?.source?.height || !e?.source?.width) {
          // Web can omit source dimensions; fall back to window size.
          setSourceDimension({ height: viewportHeight, width: viewportWidth })
          return
        }

        setSourceDimension({ height: e.source.height, width: e.source.width })
      }}
    />
  )
}
