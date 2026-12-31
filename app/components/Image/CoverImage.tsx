import { api } from "@/services/api"
import { logger } from "@/utils/logger"
import { useEffect, useRef, useState } from "react"
import { Image, type ImageProps } from "./Image"

// 表紙は expo-image の web 実装では headers 付きだと fetch → blob を 1 回しか行わず、
// 失敗しても onError が呼ばれるだけで再フェッチされない。Calibre の Digest nonce は
// 3600 秒で失効するため、一覧を長時間開いたままスクロールすると、新しく表示された
// 表紙だけが 401 のまま残る。onError 時に指数バックオフで再マウントし、初回リトライでは
// challenge を取り直して認証ヘッダーを付け直す（一時的な通信失敗にも有効）。
const MAX_RETRY_ATTEMPTS = 3
const RETRY_DELAYS_MS = [1000, 2000, 4000]
const LAST_RETRY_DELAY_MS = RETRY_DELAYS_MS.at(-1) ?? 4000

function getSourceUri(source: ImageProps["source"]): string | undefined {
  if (typeof source === "string") {
    return source
  }
  if (source && typeof source === "object" && !Array.isArray(source) && "uri" in source) {
    return (source as { uri?: string | null }).uri ?? undefined
  }
  return undefined
}

function getSourceHeaders(source: ImageProps["source"]): Record<string, string> | undefined {
  if (source && typeof source === "object" && !Array.isArray(source) && "headers" in source) {
    return (source as { headers?: Record<string, string> | null }).headers ?? undefined
  }
  return undefined
}

export type CoverImageProps = ImageProps

export function CoverImage(props: CoverImageProps) {
  const uri = getSourceUri(props.source)
  const [retryToken, setRetryToken] = useState(0)
  const [retrySource, setRetrySource] = useState<ImageProps["source"]>()
  const attemptRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const uriRef = useRef(uri)
  const sourceRef = useRef(props.source)

  // タイマー発火時に最新の URI / source を参照する。URI が変わっていたら
  // （FlashList のリサイクルで別の本に差し替わった等）結果を破棄する。
  useEffect(() => {
    uriRef.current = getSourceUri(props.source)
    sourceRef.current = props.source
  }, [props.source])

  // リトライ状態は URI（本）が変わったときだけリセットする。認証ヘッダーが
  // 更新されて source オブジェクトが作り直された場合にリセットすると、
  // 再交渉 → 再フェッチ → 失敗 → リセットのループになり得るため。
  // biome-ignore lint/correctness/useExhaustiveDependencies: URI の変化だけでリセットする
  useEffect(() => {
    attemptRef.current = 0
    setRetryToken(0)
    setRetrySource(undefined)
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [uri])

  const handleImageError: NonNullable<ImageProps["onError"]> = (event) => {
    props.onError?.(event)

    // リトライ待ちの間に同じ画像から複数回 onError が来ても増殖させない。
    if (!uri || timerRef.current !== null) return
    const attempt = attemptRef.current
    if (attempt >= MAX_RETRY_ATTEMPTS) return
    attemptRef.current = attempt + 1
    const failedUri = uri
    const delay = RETRY_DELAYS_MS[attempt] ?? LAST_RETRY_DELAY_MS

    timerRef.current = setTimeout(() => {
      void (async () => {
        if (attempt === 0) {
          // 期限切れの Digest nonce を取り直す。Basic / 未認証では何もしない。
          await api.renegotiateDigestAuth(failedUri)
        }
        if (uriRef.current !== failedUri) {
          timerRef.current = null
          return
        }

        const current = sourceRef.current
        const headers = api.getAuthHeaders(failedUri) ?? getSourceHeaders(current)
        logger.debug("Cover image retry", {
          attempt: attempt + 1,
          uri: failedUri,
          refreshed: !!headers,
        })
        const nextSource: ImageProps["source"] =
          typeof current === "object" && current !== null && !Array.isArray(current)
            ? { ...current, uri: failedUri, ...(headers ? { headers } : {}) }
            : { uri: failedUri, ...(headers ? { headers } : {}) }

        setRetrySource(nextSource)
        // key を変えて expo-image を再マウントし、同一 URI でも fetch をやり直す。
        setRetryToken((currentToken) => currentToken + 1)
        timerRef.current = null
      })()
    }, delay)
  }

  const effectiveSource =
    retrySource && getSourceUri(retrySource) === uri ? retrySource : props.source

  return (
    <Image
      key={retryToken}
      {...props}
      source={effectiveSource}
      onError={handleImageError}
      onLoad={(event) => {
        // 一度表示できたら失敗回数を戻す（長時間の起動で nonce 失効が繰り返しても
        // 上限に達したままリトライできなくならないように）。
        attemptRef.current = 0
        props.onLoad?.(event)
      }}
    />
  )
}
