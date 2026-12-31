/**
 * This Api class lets you define an API endpoint and methods to request
 * data and process it.
 *
 * See the [Backend API Integration](https://github.com/infinitered/ignite/blob/master/docs/Backend-API-Integration.md)
 * documentation for more details.
 */
import Config from "@/config"
import {
  buildCalibreProxyBase,
  toCalibreRequestUrl,
  toCalibreUpstreamUrl,
} from "@/utils/calibreProxy"
import { logger } from "@/utils/logger"
import { perfLog, perfNow } from "@/utils/perf"
import { type ApiResponse, type ApisauceInstance, create } from "apisauce"
import type { AxiosError } from "axios"
import { type Directory, type DownloadOptions, File as FileSystemFile } from "expo-file-system"
import { Platform } from "react-native"
import { type GeneralApiProblem, getGeneralApiProblem } from "./apiProblem"
import {
  type DigestChallenge,
  computeDigestHeader,
  generateCnonce,
  parseDigestChallenge,
} from "./digestAuth"

import type {
  ApiBookFile,
  ApiBookInfo,
  ApiBookInfoCore,
  ApiBookManifestResultType,
  ApiBookManifestStatusType,
  ApiCalibreInterfaceType,
  ApiConfig,
  ApiConversionBookData,
  ApiConversionStart,
  ApiConversionStatus,
  ApiFeedResponse,
  ApiTagBrowser,
  CalibreAnnotation,
  LastReadPosition,
  SetBookMetadata,
  SetBookResult,
} from "./api.types"

/**
 * Configuring the apisauce instance.
 */
export const DEFAULT_API_CONFIG: ApiConfig = {
  url: Config.API_URL,
  timeout: 20000,
}

/**
 * Manages all requests to the API. You can use this class to build out
 * various requests that you need to call from your backend API.
 */
export class Api {
  apisauce: ApisauceInstance
  config: ApiConfig
  authenticaion!: Record<string, string>
  private credentials: { username: string; password: string; basicToken: string } | null = null
  private authMethod: "basic" | "digest" | null = null
  private digestChallenge: DigestChallenge | null = null
  private digestNc = 0
  /** 進行中の Digest 再交渉。同時リトライで HEAD を多重実行しないための共有 Promise。 */
  private digestRenegotiation: Promise<void> | null = null
  private authStateVersion = 0
  // Electrobun でローカルプロキシを使うとき、上流の URL とプロキシのベースを
  // 分けて保持する。Digest の uri は上流のパスで計算する必要がある。
  private originalBaseUrl: string | null = null
  private calibreProxyBase: string | null = null
  private _cachedBasicHeader: Record<string, string> | undefined = undefined
  private _cachedBasicToken: string | undefined = undefined
  private authStateListeners = new Set<(version: number) => void>()

  /**
   * Set up our API instance. Keep this lightweight!
   */
  constructor(config: ApiConfig = DEFAULT_API_CONFIG) {
    this.config = config
    this.apisauce = create({
      baseURL: this.config.url,
      timeout: this.config.timeout,
      headers: {
        Accept: "application/atom+xml",
      },
    })
    this.setupAuthInterceptors()
  }

  setUrl(baseUrl: string) {
    const normalized = baseUrl.trim().replace(/\/+$/, "")
    this.originalBaseUrl = normalized || null
    this.calibreProxyBase = normalized ? buildCalibreProxyBase(normalized) : null
    // Electrobun では同一オリジンのローカルプロキシ経由にする（CORS 回避）。
    this.apisauce.setBaseURL(this.calibreProxyBase ?? normalized)
  }

  /**
   * 上流の Calibre URL を、必要ならプロキシ URL に変換する。
   * すでにプロキシ URL の場合はそのまま返す。
   */
  toRequestUrl(target: string): string {
    return toCalibreRequestUrl(this.originalBaseUrl, target)
  }

  setAuthorization(token: string) {
    this.apisauce.setHeader("Authorization", `Basic ${token}`)
  }

  clearAuthorization() {
    this.apisauce.deleteHeader("Authorization")
  }

  /**
   * Store credentials for HTTP auth negotiation (Basic or Digest).
   * No Authorization header is set immediately — the interceptors will
   * handle the server challenge and pick the right scheme automatically.
   */
  setCredentials(username: string, password: string, basicToken: string) {
    this.credentials = { username, password, basicToken }
    this.authMethod = null
    this.digestChallenge = null
    this.digestNc = 0
    this.apisauce.deleteHeader("Authorization")
    this.notifyAuthStateChanged()
  }

  clearCredentials() {
    this.credentials = null
    this.authMethod = null
    this.digestChallenge = null
    this.digestNc = 0
    this.apisauce.deleteHeader("Authorization")
    this.notifyAuthStateChanged()
  }

  getAuthStateVersion(): number {
    return this.authStateVersion
  }

  subscribeAuthState(listener: (version: number) => void): () => void {
    this.authStateListeners.add(listener)
    return () => {
      this.authStateListeners.delete(listener)
    }
  }

  private notifyAuthStateChanged() {
    this.authStateVersion += 1
    for (const listener of this.authStateListeners) {
      listener(this.authStateVersion)
    }
  }

  /**
   * Return the correct Authorization header for a given URL.
   * For Digest auth the header is URL-specific (the URI is part of the hash).
   * For Basic auth the header is the same regardless of URL.
   * Used by image loaders, file downloads, and viewers that bypass axios.
   */
  getAuthHeaders(url?: string, method = "GET"): Record<string, string> | undefined {
    if (!this.credentials) return undefined

    if (this.authMethod === "digest" && this.digestChallenge) {
      if (!url) return undefined
      this.digestNc++
      const cnonce = generateCnonce()
      const uri = this.getDigestUri(url)
      return {
        Authorization: computeDigestHeader(
          this.digestChallenge,
          this.credentials.username,
          this.credentials.password,
          method,
          uri,
          this.digestNc,
          cnonce,
        ),
      }
    }

    if (this.credentials.basicToken) {
      if (this._cachedBasicToken !== this.credentials.basicToken) {
        this._cachedBasicToken = this.credentials.basicToken
        this._cachedBasicHeader = { Authorization: `Basic ${this.credentials.basicToken}` }
      }
      return this._cachedBasicHeader
    }

    return undefined
  }

  private mergeRequestHeaders(
    headers?: HeadersInit,
    authHeaders?: Record<string, string>,
  ): Record<string, string> | undefined {
    if (!headers && !authHeaders) {
      return undefined
    }

    const mergedHeaders: Record<string, string> = {}

    if (headers) {
      if (typeof Headers !== "undefined" && headers instanceof Headers) {
        headers.forEach((value, key) => {
          mergedHeaders[key] = value
        })
      } else if (Array.isArray(headers)) {
        for (const [key, value] of headers) {
          mergedHeaders[key] = value
        }
      } else {
        Object.assign(mergedHeaders, headers)
      }
    }

    if (authHeaders) {
      Object.assign(mergedHeaders, authHeaders)
    }

    return mergedHeaders
  }

  private getDigestUri(url?: string, baseURL?: string): string {
    const upstreamUrl = url
      ? toCalibreUpstreamUrl(url, this.calibreProxyBase, this.originalBaseUrl)
      : url
    const base = this.originalBaseUrl ?? baseURL ?? this.apisauce.getBaseURL()
    try {
      const baseUrl = new URL(base)
      if (!upstreamUrl) {
        return baseUrl.pathname + baseUrl.search
      }

      // 絶対 URL はそのまま、相対パスは axios と同じくベースのパスの下に連結する。
      // new URL("/x", "http://host/calibre") はベースのパスを捨ててしまうため使わない。
      if (/^https?:\/\//i.test(upstreamUrl)) {
        const absoluteUrl = new URL(upstreamUrl)
        return absoluteUrl.pathname + absoluteUrl.search
      }

      const basePath = baseUrl.pathname.replace(/\/+$/, "")
      const path = upstreamUrl.startsWith("/") ? upstreamUrl : `/${upstreamUrl}`
      return `${basePath}${path}`
    } catch {
      if (!upstreamUrl) return "/"
      return upstreamUrl.startsWith("/") ? upstreamUrl : `/${upstreamUrl}`
    }
  }

  private setupAuthInterceptors() {
    const axiosInstance = this.apisauce.axiosInstance

    // Proactively add auth header for subsequent requests after
    // the server's auth method has been determined.
    axiosInstance.interceptors.request.use((config) => {
      const cfg = config as typeof config & { _authRetry?: boolean }
      // Skip if this is a retry from the response interceptor (header already set)
      if (cfg._authRetry) return config

      if (!this.credentials) return config

      if (this.digestChallenge) {
        this.digestNc++
        const cnonce = generateCnonce()
        const uri = this.getDigestUri(config.url, config.baseURL)
        const method = (config.method || "GET").toUpperCase()

        config.headers.Authorization = computeDigestHeader(
          this.digestChallenge,
          this.credentials.username,
          this.credentials.password,
          method,
          uri,
          this.digestNc,
          cnonce,
        )
      } else if (this.authMethod === "basic") {
        config.headers.Authorization = `Basic ${this.credentials.basicToken}`
      }
      // If authMethod is null, no header is sent — the server will challenge us
      return config
    })

    // Handle 401 challenges: parse the auth challenge and retry with the
    // correct scheme (Basic or Digest).
    // The challenge normally arrives in WWW-Authenticate. On desktop/web the
    // same-origin Calibre proxy renames it to X-Calibre-WWW-Authenticate so the
    // WebView does not intercept the 401 with its own native auth dialog.
    // Also handles the case where no challenge is accessible (e.g., CORS
    // blocking on web) by trying Basic auth as a fallback.
    axiosInstance.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config as typeof error.config & {
          _authRetry?: boolean
        }
        if (!originalRequest || originalRequest._authRetry) {
          return Promise.reject(error)
        }

        if (error.response?.status === 401 && this.credentials) {
          const headers = error.response.headers
          const wwwAuthenticate =
            typeof headers?.get === "function"
              ? headers.get("www-authenticate") ?? headers.get("x-calibre-www-authenticate")
              : headers?.["WWW-Authenticate"] ??
                headers?.["www-authenticate"] ??
                headers?.["X-Calibre-WWW-Authenticate"] ??
                headers?.["x-calibre-www-authenticate"]

          // Build a clean retry config to avoid issues with reusing
          // processed axios configs.
          const retryHeaders =
            typeof originalRequest.headers?.toJSON === "function"
              ? { ...originalRequest.headers.toJSON() }
              : { ...(originalRequest.headers ?? {}) }

          const retryConfig = {
            method: originalRequest.method,
            url: originalRequest.url,
            baseURL: originalRequest.baseURL,
            headers: retryHeaders,
            params: originalRequest.params,
            data: originalRequest.data,
            timeout: originalRequest.timeout,
            responseType: originalRequest.responseType,
            _authRetry: true,
          }

          if (wwwAuthenticate) {
            // Try Digest first
            const challenge = parseDigestChallenge(wwwAuthenticate)
            if (challenge) {
              this.digestChallenge = challenge
              this.authMethod = "digest"
              this.digestNc = 1
              this.notifyAuthStateChanged()
              const cnonce = generateCnonce()
              const uri = this.getDigestUri(originalRequest.url, originalRequest.baseURL)
              const method = (originalRequest.method || "GET").toUpperCase()

              retryConfig.headers.Authorization = computeDigestHeader(
                challenge,
                this.credentials.username,
                this.credentials.password,
                method,
                uri,
                this.digestNc,
                cnonce,
              )

              try {
                return await axiosInstance.request(retryConfig)
              } catch {
                this.digestChallenge = null
                this.authMethod = null
                this.digestNc = 0
                this.notifyAuthStateChanged()
                return Promise.reject(error)
              }
            }

            // Fall back to Basic if the challenge header indicates Basic
            if (wwwAuthenticate.toLowerCase().startsWith("basic")) {
              this.authMethod = "basic"
              this.apisauce.setHeader("Authorization", `Basic ${this.credentials.basicToken}`)
              this.notifyAuthStateChanged()
              retryConfig.headers.Authorization = `Basic ${this.credentials.basicToken}`

              try {
                return await axiosInstance.request(retryConfig)
              } catch {
                this.authMethod = null
                this.apisauce.deleteHeader("Authorization")
                this.notifyAuthStateChanged()
                return Promise.reject(error)
              }
            }
          }

          // Auth challenge header not available (e.g. CORS blocking on web).
          // Try Basic auth first; if the server rejects it with 400
          // "Unsupported authentication method", it needs Digest auth —
          // but we can't negotiate Digest without the challenge.
          if (!wwwAuthenticate && !this.authMethod) {
            logger.warn(
              "Auth challenge header not available. Trying Basic auth.",
              "If using a CORS proxy, expose: X-Calibre-WWW-Authenticate",
            )
            retryConfig.headers.Authorization = `Basic ${this.credentials.basicToken}`

            try {
              const retryResponse = await axiosInstance.request(retryConfig)
              // Basic auth worked
              this.authMethod = "basic"
              this.apisauce.setHeader("Authorization", `Basic ${this.credentials.basicToken}`)
              this.notifyAuthStateChanged()
              return retryResponse
            } catch (basicError) {
              const basicStatus = (basicError as AxiosError)?.response?.status
              const basicData = (basicError as AxiosError)?.response?.data
              if (
                basicStatus === 400 &&
                typeof basicData === "string" &&
                basicData.includes("Unsupported")
              ) {
                // Server requires Digest auth but we can't negotiate
                // without the challenge. Propagate as 401
                // so the LoginModal shows with a helpful error.
                logger.error(
                  "Server requires Digest auth but the auth challenge header is not accessible.",
                  "Update your CORS proxy config to expose: X-Calibre-WWW-Authenticate",
                )
              }
              return Promise.reject(error)
            }
          }
        }

        return Promise.reject(error)
      },
    )
  }

  /**
   * Make a HEAD request to the given URL so the axios interceptors can run
   * the 401 challenge-response and determine the auth method (Basic / Digest).
   * Call this before any download that bypasses axios (e.g. File.downloadFileAsync).
   */
  private async ensureAuthNegotiated(url: string): Promise<void> {
    if (this.authMethod !== null || !this.credentials) return
    try {
      await this.apisauce.axiosInstance.head(url)
    } catch {
      // Auth negotiation is handled by the interceptors.
      // Errors here (including the initial 401 challenge) are expected.
    }
  }

  /**
   * Download a file with automatic Digest/Basic auth handling.
   *
   * Unlike File.downloadFileAsync, this method:
   * 1. Ensures auth has been negotiated via axios (handles the case where
   *    authMethod is null after an app restart).
   * 2. Retries once on a 401 response to handle stale Digest nonces.
   */
  async downloadFileWithAuth(
    url: string,
    destination: FileSystemFile | Directory,
    options?: DownloadOptions,
  ): ReturnType<typeof FileSystemFile.downloadFileAsync> {
    const requestUrl = this.toRequestUrl(url)
    await this.ensureAuthNegotiated(requestUrl)
    const headers = this.getAuthHeaders(url)
    try {
      return await FileSystemFile.downloadFileAsync(requestUrl, destination, {
        ...options,
        headers,
      })
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      // Both iOS ("status 401") and Android ("status: 401") use this pattern.
      if (/status:?\s*401/i.test(msg) && this.credentials) {
        // Stale nonce or auth not yet negotiated — reset and retry once.
        this.digestChallenge = null
        this.authMethod = null
        this.digestNc = 0
        this.notifyAuthStateChanged()
        await this.ensureAuthNegotiated(requestUrl)
        const retryHeaders = this.getAuthHeaders(url)
        return FileSystemFile.downloadFileAsync(requestUrl, destination, {
          ...options,
          headers: retryHeaders,
        })
      }
      // Android の File.downloadFileAsync は OkHttpClient の既定設定
      // （readTimeout=10秒）を使い、JS から変更できない。タイムアウト時は
      // React Native の fetch（readTimeout=120秒）へフォールバックする。
      // writableStream() は File のみの API なので、Directory 宛では再試行しない。
      if (this.isDownloadTimeout(msg) && "writableStream" in destination) {
        return this.downloadViaFetchStream(url, destination as FileSystemFile)
      }
      throw error
    }
  }

  /**
   * Android の OkHttpClient 既定 readTimeout(10秒) によるタイムアウトを検出する。
   * OkHttp は "timeout" / "Read timed out" / SocketTimeoutException のような
   * メッセージを返す。iOS でも同様の文言が来るため、プラットフォームを問わず判定する。
   */
  private isDownloadTimeout(message: string): boolean {
    return /timeout|timed out|SocketTimeoutException/i.test(message)
  }

  /**
   * fetch() + writableStream() でファイルをストリーミング書き込みする
   * タイムアウト用フォールバック。fetchWithAuth が認証ヘッダーを付与する。
   */
  private async downloadViaFetchStream(
    url: string,
    destination: FileSystemFile,
  ): Promise<FileSystemFile> {
    const response = await this.fetchWithAuth(url)
    if (!response.ok) {
      throw new Error(`Download failed with status ${response.status}`)
    }
    if (!response.body) {
      throw new Error("Download failed: response body is empty")
    }

    // 途中まで書き込まれた部分ファイルの上書きを避けるため、先に削除する
    if (destination.exists) {
      destination.delete()
    }

    const reader = response.body.getReader()
    const writer = destination.writableStream().getWriter()
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        await writer.write(value)
      }
      await writer.close()
    } catch (streamError) {
      await writer.abort(streamError)
      throw streamError
    }
    return destination
  }

  /**
   * Digest の nonce が期限切れ（画像 fetch の 401 連発）した後に challenge を取り直す。
   * axios 経由のリクエストは 401 インターセプタが自動で再交渉するが、
   * expo-image 等の画像 fetch は 401 を再交渉せず stale な nonce を使い続けるため、
   * ビューアの BookPage や一覧の表紙リトライから明示的に呼ぶ。Basic は有効期限が無いため対象外。
   * 未交渉（authMethod が null）からも呼べるようにし、再交渉失敗やアプリ再読み込みで
   * 状態がリセットされた後の表紙リトライでも challenge を取り直せるようにする。
   *
   * 複数の表紙が同時に失敗しても HEAD は 1 回にまとめる。また、交渉中に
   * notifyAuthStateChanged を呼ぶと、まだ Digest チャレンジが無い状態で
   * 一覧のソースが再構築され、全表紙が Basic（またはヘッダー無し）で
   * 再フェッチして 401 を連鎖させるため、通知はチャレンジ取得を担う
   * インターセプタに任せる。
   */
  async renegotiateDigestAuth(url: string): Promise<void> {
    if (!this.credentials) return
    if (this.digestRenegotiation) return this.digestRenegotiation
    if (this.authMethod === "basic") return

    const requestUrl = this.toRequestUrl(url)
    this.digestChallenge = null
    this.authMethod = null
    this.digestNc = 0

    const renegotiation = this.ensureAuthNegotiated(requestUrl)
    this.digestRenegotiation = renegotiation
    const clear = () => {
      if (this.digestRenegotiation === renegotiation) {
        this.digestRenegotiation = null
      }
    }
    void renegotiation.then(clear, clear)
    return renegotiation
  }

  /**
   * Fetch a resource with automatic Digest/Basic auth handling.
   * Useful for callers that bypass axios but still need per-URL Digest headers.
   */
  async fetchWithAuth(url: string, init: RequestInit = {}): Promise<Response> {
    const requestUrl = this.toRequestUrl(url)
    // FormData の Content-Type はブラウザに boundary 付きで設定させる。
    // apisauce の既定ヘッダー（application/json）をそのまま渡すと
    // multipart の boundary が付かず、サーバー側で本文を解釈できない。
    const headers =
      typeof FormData !== "undefined" && init.body instanceof FormData
        ? this.withoutContentType(init.headers)
        : init.headers

    if (!this.credentials) {
      return fetch(requestUrl, { ...init, headers })
    }

    const method = (init.method || "GET").toUpperCase()
    await this.ensureAuthNegotiated(requestUrl)

    const response = await fetch(requestUrl, {
      ...init,
      headers: this.mergeRequestHeaders(headers, this.getAuthHeaders(url, method)),
    })

    if (response.status !== 401) {
      return response
    }

    this.digestChallenge = null
    this.authMethod = null
    this.digestNc = 0
    this.notifyAuthStateChanged()

    await this.ensureAuthNegotiated(requestUrl)

    return fetch(requestUrl, {
      ...init,
      headers: this.mergeRequestHeaders(headers, this.getAuthHeaders(url, method)),
    })
  }

  private withoutContentType(headers: HeadersInit | undefined): HeadersInit | undefined {
    if (!headers) return headers

    if (typeof Headers !== "undefined" && headers instanceof Headers) {
      const copy = new Headers(headers)
      copy.delete("Content-Type")
      return copy
    }

    if (Array.isArray(headers)) {
      return headers.filter(([key]) => key.toLowerCase() !== "content-type")
    }

    const copy: Record<string, string> = { ...(headers as Record<string, string>) }
    for (const key of Object.keys(copy)) {
      if (key.toLowerCase() === "content-type") delete copy[key]
    }
    return copy
  }

  getBookDownloadUrl(format: string, bookId: number, libraryId: string): string {
    return `${this.apisauce.getBaseURL()}/get/${encodeURIComponent(
      format,
    )}/${bookId}/${encodeURIComponent(libraryId)}`
  }

  getBookThumbnailUrl(bookId: number, libraryId: string, size = "300x400"): string {
    return `${this.apisauce.getBaseURL()}/get/thumb/${bookId}/${encodeURIComponent(
      libraryId,
    )}?sz=${encodeURIComponent(size)}`
  }

  getInlineBookUrl(format: string, bookId: number, libraryId = "config"): string {
    return `${this.apisauce.getBaseURL()}/get/${encodeURIComponent(
      format,
    )}/${bookId}/${encodeURIComponent(libraryId)}?content_disposition=inline`
  }

  getBookFileUrl(
    bookId: number,
    format: string,
    size: number,
    hash: number,
    path: string,
    libraryId: string,
    baseUrl?: string,
  ): string {
    if (/^(https?:)?\/\//i.test(path)) {
      return this.toRequestUrl(path)
    }

    const targetBaseUrl = baseUrl ?? this.apisauce.getBaseURL()
    // baseURL にはプロキシのパス（%3A を含む）が入るため、URL 全体を encodeURI すると
    // %3A が %253A になって二重エンコードされる。パス要素だけを個別にエンコードする。
    const encodedPath = path
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/")
    return `${targetBaseUrl}/book-file/${bookId}/${encodeURIComponent(
      format,
    )}/${size}/${hash}/${encodedPath}?library_id=${encodeURIComponent(libraryId)}`
  }

  /**
   * Upload a cover image to Calibre using the cdb/set-cover binary endpoint.
   * Uses apisauce (axios) so that auth interceptors handle authentication
   * identically to editBook / other API calls.
   */
  async setCoverBinary(
    libraryId: string,
    bookId: number,
    imageBlob: Blob,
  ): Promise<{ kind: "ok" } | GeneralApiProblem> {
    const endpoint = `cdb/set-cover/${bookId}/${libraryId}`
    logger.debug("[Api] setCoverBinary", {
      endpoint,
      blobSize: imageBlob.size,
      blobType: imageBlob.type,
    })

    try {
      // Axios default transformRequest passes Uint8Array.buffer (ArrayBuffer)
      // as-is, which is exactly what Calibre's set-cover handler expects
      // (raw image bytes via request_body_file).
      const arrayBuffer = await imageBlob.arrayBuffer()
      const body = new Uint8Array(arrayBuffer)

      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- apisauce types data as {},
      // but axios supports ArrayBufferView natively without JSON serialisation.
      const response: ApiResponse<unknown> = await this.apisauce.post(
        endpoint,
        body as unknown as Record<string, never>,
        {
          headers: { "Content-Type": imageBlob.type || "application/octet-stream" },
        },
      )

      logger.debug("[Api] setCoverBinary response", {
        ok: response.ok,
        status: response.status,
        problem: response.problem,
      })

      if (!response.ok) {
        logger.warn("[Api] setCoverBinary failed", {
          status: response.status,
          data: response.data,
        })
        const problem = getGeneralApiProblem(response)
        if (problem) return problem
        return { kind: "rejected" }
      }

      return { kind: "ok" }
    } catch (error) {
      logger.error("[Api] setCoverBinary unexpected error", error)
      return { kind: "rejected" }
    }
  }

  /**
   * Connnect OPDS Server
   *
   * @returns {(Promise<{ kind: "ok"; data: any } | GeneralApiProblem>)}
   * @memberof Api
   */

  // biome-ignore lint/suspicious/noExplicitAny: <explanation>
  async loadOPDS(path?: string): Promise<{ kind: "ok"; data: any } | GeneralApiProblem> {
    // make the api call
    const requestPath = path ? this.toRequestUrl(path) : path
    const response: ApiResponse<ApiFeedResponse> = await this.apisauce.get(requestPath ?? "")

    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }

    return { kind: "ok", data: response.data }
  }

  /**
   * Initialize Calibre
   *
   * @returns {(Promise<{ kind: "ok"; data: ApiCalibreInterfaceType } | GeneralApiProblem>)}
   * @memberof Api
   */
  async initializeCalibre(): Promise<
    { kind: "ok"; data: ApiCalibreInterfaceType } | GeneralApiProblem
  > {
    const response: ApiResponse<ApiCalibreInterfaceType> = await this.apisauce.get(
      `/interface-data/update?${Date.now()}`,
    )
    // TEMP DIAGNOSTIC
    console.log(
      "TEMP DIAGNOSTIC initializeCalibre response",
      JSON.stringify({
        ok: response.ok,
        status: response.status,
        problem: response.problem,
        baseURL: this.apisauce.getBaseURL(),
      }),
    )

    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      // TEMP DIAGNOSTIC
      console.log("TEMP DIAGNOSTIC initializeCalibre problem", JSON.stringify(problem))
      if (problem) return problem
    }

    return { kind: "ok", data: response.data as ApiCalibreInterfaceType }
  }

  /**
   * get Library
   *
   * @returns {(Promise<{ kind: "ok"; data: ApiBookInfo  } | GeneralApiProblem>)}
   * @memberof Api
   */
  async getLibrary(
    library: string,
    searchText: string,
    sort: string,
    sortOrder: string,
    vl?: string | null,
    num?: number,
  ): Promise<{ kind: "ok"; data: ApiBookInfo } | GeneralApiProblem> {
    const encodedSearchText = searchText ? encodeURIComponent(searchText) : ""

    const perfStart = perfNow()
    const response: ApiResponse<ApiBookInfo> = await this.apisauce.get(
      `interface-data/books-init?library_id=${library}${
        encodedSearchText ? `&search=${encodedSearchText}` : ""
      }${vl ? `&vl=${encodeURIComponent(vl)}` : ""}${
        num != null ? `&num=${num}` : ""
      }&sort=${sort}.${sortOrder}&${Date.now()}`,
    )

    const headers = response.headers as Record<string, string> | undefined
    perfLog("search", "api.getLibrary", {
      ms: Math.round((perfNow() - perfStart) * 10) / 10,
      ok: response.ok,
      status: response.status ?? null,
      contentLength: headers?.["content-length"] ?? headers?.["Content-Length"] ?? "",
      num: num ?? null,
      queryLength: searchText.length,
      query: searchText.slice(0, 120),
      vl: vl ?? "",
    })

    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }

    return { kind: "ok", data: response.data as ApiBookInfo }
  }

  /**
   * get mote library
   *
   * @returns {(Promise<{ kind: "ok"; data: unknown } | GeneralApiProblem>)}
   * @memberof Api
   */
  async getMoreLibrary(
    library: string,
    json: Record<string, unknown>,
  ): Promise<{ kind: "ok"; data: ApiBookInfoCore } | GeneralApiProblem> {
    logger.debug("getMoreLibrary", library, json)
    const response: ApiResponse<ApiBookInfoCore> = await this.apisauce.post(
      `interface-data/more-books?library_id=${library}`,
      json,
    )

    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }

    return { kind: "ok", data: response.data as ApiBookInfoCore }
  }

  /**
   * get Tag Browser
   *
   * @returns {(Promise<{ kind: "ok"; data: ApiTagBrowser } | GeneralApiProblem>)}
   * @memberof Api
   */
  async getTagBrowser(
    library: string,
  ): Promise<{ kind: "ok"; data: ApiTagBrowser } | GeneralApiProblem> {
    const response: ApiResponse<ApiTagBrowser> = await this.apisauce.get(
      `interface-data/tag-browser?collapse_at=25&hide_empty_categories=no&library_id=${library}&partition_method=first%20letter&sort_tags_by=name`,
    )

    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }

    return { kind: "ok", data: response.data as ApiTagBrowser }
  }

  /**
   * Check Book Converting
   *
   * @returns {(Promise<{ kind: "ok"; data: ApiBookManifestStatusType } | GeneralApiProblem>)}
   * @memberof Api
   */
  async CheckBookConverting(
    libraryId: string,
    bookId: number,
    bookType: string,
    convertParams?: Record<string, string | number | boolean>,
  ): Promise<
    | {
        kind: "ok"
        data: ApiBookManifestStatusType | ApiBookManifestResultType
      }
    | GeneralApiProblem
  > {
    const extraQuery = convertParams
      ? Object.entries(convertParams)
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
          .join("&")
      : ""
    const response: ApiResponse<ApiBookManifestStatusType | ApiBookManifestResultType> =
      await this.apisauce.get(
        `book-manifest/${bookId}/${bookType}?library_id=${libraryId}&${Date.now()}${
          extraQuery ? `&${extraQuery}` : ""
        }`,
      )

    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }

    return {
      kind: "ok",
      data: response.data as ApiBookManifestStatusType | ApiBookManifestResultType,
    }
  }

  /**
   * Start book conversion via Calibre Content Server.
   *
   * Calls `POST conversion/start/{bookId}?library_id={libraryId}`
   * and passes conversion settings in the JSON body.
   *
   * Calibre's `queue_job` reads `conversion_data['options']` for conversion
   * parameters, so they must be nested under the `options` key.
   */
  async startConversion(
    libraryId: string,
    bookId: number,
    inputFmt: string,
    outputFmt: string,
    convertParams?: Record<string, string | number | boolean>,
  ): Promise<{ kind: "ok"; data: ApiConversionStart } | GeneralApiProblem> {
    const requestBody = {
      input_fmt: inputFmt,
      output_fmt: outputFmt,
      options: convertParams ?? {},
    }
    const response: ApiResponse<ApiConversionStart> = await this.apisauce.post(
      `conversion/start/${bookId}?library_id=${encodeURIComponent(libraryId)}`,
      requestBody,
    )

    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }

    return { kind: "ok", data: response.data as ApiConversionStart }
  }

  async getConversionStatus(
    libraryId: string,
    jobId: number,
  ): Promise<{ kind: "ok"; data: ApiConversionStatus } | GeneralApiProblem> {
    const response: ApiResponse<ApiConversionStatus> = await this.apisauce.get(
      `conversion/status/${jobId}?library_id=${encodeURIComponent(libraryId)}`,
    )

    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }

    return { kind: "ok", data: response.data as ApiConversionStatus }
  }

  async getConversionBookData(
    libraryId: string,
    bookId: number,
    inputFmt?: string,
    outputFmt?: string,
  ): Promise<{ kind: "ok"; data: ApiConversionBookData } | GeneralApiProblem> {
    const query = [
      `library_id=${encodeURIComponent(libraryId)}`,
      inputFmt ? `input_fmt=${encodeURIComponent(inputFmt)}` : "",
      outputFmt ? `output_fmt=${encodeURIComponent(outputFmt)}` : "",
    ]
      .filter(Boolean)
      .join("&")

    const response: ApiResponse<ApiConversionBookData> = await this.apisauce.get(
      `conversion/book-data/${bookId}?${query}`,
    )

    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }

    return { kind: "ok", data: response.data as ApiConversionBookData }
  }

  /**
   * Get library information
   *
   * @returns {(Promise<{ kind: "ok"; data: ApiBookFile } | GeneralApiProblem>)}
   * @memberof Api
   */
  async getLibraryInformation(
    libraryId: string,
    bookId: number,
    bookType: string,
    bookSize: number,
    hash: number,
    spine: string,
  ): Promise<{ kind: "ok"; data: ApiBookFile } | GeneralApiProblem> {
    const response: ApiResponse<ApiBookFile> = await this.apisauce.get(
      `book-file/${bookId}/${bookType}/${bookSize}/${hash}/${spine}?library_id=${libraryId}&${Date.now()}`,
    )

    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }

    return { kind: "ok", data: response.data as ApiBookFile }
  }

  /**
   * Delete the book with the specified ID.
   * @param libraryId
   * @param bookId
   * @returns
   */
  async deleteBook(libraryId: string, bookId: number) {
    const response: ApiResponse<unknown> = await this.apisauce.post(
      `cdb/delete-books/${bookId}/${libraryId}?${Date.now()}`,
    )

    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }

    return { kind: "ok" }
  }

  /**
   * Delete multiple books in parallel.
   * @param libraryId
   * @param bookIds
   */
  async deleteBooks(libraryId: string, bookIds: number[]) {
    const results = await Promise.all(bookIds.map((bookId) => this.deleteBook(libraryId, bookId)))
    const failed = results.find((r) => r.kind !== "ok")
    if (failed) return failed
    return { kind: "ok" as const }
  }

  /**
   * Delete the book with the specified ID.
   * @param libraryId
   * @param bookId
   * @returns
   */
  async editBook(libraryId: string, bookId: number, bookData: SetBookMetadata) {
    const fieldNames = Object.keys(bookData.changes ?? {})
    logger.debug("[Api] editBook request", {
      url: `cdb/set-fields/${bookId}/${libraryId}`,
      fieldNames,
      coverLength:
        typeof bookData.changes?.cover === "string"
          ? (bookData.changes.cover as string).length
          : undefined,
    })
    const response: ApiResponse<SetBookResult> = await this.apisauce.post(
      `cdb/set-fields/${bookId}/${libraryId}`,
      bookData,
    )
    logger.debug("[Api] editBook response", {
      ok: response.ok,
      status: response.status,
      problem: response.problem,
      data: response.data,
    })

    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }

    return { kind: "ok", data: response.data as SetBookResult }
  }

  async uploadFile(
    fileName: string,
    libraryName: string,
    file: string | File,
  ): Promise<{ kind: "ok" } | GeneralApiProblem> {
    // file はバイナリ実体（File）のため、ログには実体を出さずメタデータのみ記録する
    logger.debug("uploadFile", {
      fileName,
      libraryName,
      size: typeof file === "string" ? undefined : file.size,
    })
    const baseUrl = this.originalBaseUrl ?? this.apisauce.getBaseURL()
    const uploadUrl = this.toRequestUrl(
      `${baseUrl}/cdb/add-book/0/n/${encodeURIComponent(fileName)}/${encodeURIComponent(
        libraryName,
      )}`,
    )

    if (typeof file === "string") {
      if (Platform.OS === "web") {
        const formData = new FormData()
        const fileUrl = this.toRequestUrl(file)
        logger.debug("[Api] request", { method: "GET", url: fileUrl })

        // blob:/file: URI の読み込み失敗（SecurityError 等）も
        // 未捕捉の例外にせず kind 付き結果で返す。
        let response: Response
        try {
          response = await fetch(fileUrl)
        } catch (error) {
          logger.warn("[Api] upload file GET threw", error)
          return { kind: "cannot-connect", temporary: true }
        }
        logger.debug("[Api] response", {
          ok: response.ok,
          status: response.status,
          url: fileUrl,
          method: "GET",
        })
        const blob = await response.blob()
        formData.append("file", blob, fileName)

        return this.postUploadForm(uploadUrl, formData, { fileName, libraryName })
      }

      const formData = new FormData()
      formData.append("file", new FileSystemFile(file), fileName)
      return this.postUploadForm(uploadUrl, formData, { fileName, libraryName })
    }

    const formData = new FormData()
    formData.append("file", file, fileName)
    return this.postUploadForm(uploadUrl, formData, { fileName, libraryName })
  }

  /**
   * uploadFile の POST 本体（string/File/Web の 3 経路で共通）。
   * fetch が throw するネットワーク断・SecurityError を kind 付き結果に変換する。
   */
  private async postUploadForm(
    uploadUrl: string,
    formData: FormData,
    meta: { fileName: string; libraryName: string },
  ): Promise<{ kind: "ok" } | GeneralApiProblem> {
    logger.debug("[Api] request", {
      method: "POST",
      url: uploadUrl,
      data: { fileName: meta.fileName, libraryName: meta.libraryName },
    })

    let response: Response
    try {
      response = await this.fetchWithAuth(uploadUrl, {
        method: "POST",
        headers: this.apisauce.headers,
        body: formData,
      })
    } catch (error) {
      logger.warn("[Api] upload POST threw", error)
      return { kind: "cannot-connect", temporary: true }
    }

    logger.debug("[Api] response", {
      ok: response.ok,
      status: response.status,
      url: uploadUrl,
      method: "POST",
      data: response,
    })

    if (!response.ok) {
      switch (response.status) {
        case 401:
          return { kind: "unauthorized" }
        case 403:
          return { kind: "forbidden" }
        case 404:
          return { kind: "not-found", message: await response.text() }
        default:
          if (response.status >= 500) {
            return { kind: "server" }
          }

          if (response.status >= 400) {
            // rejected（主に上流の 400）の本文は原因特定の手がかりになる。
            // Calibre のエラーメッセージ（例: "A request body containing the
            // file data must be specified"）をログに残し、kind にも載せる。
            let message = ""
            try {
              message = await response.text()
            } catch (error) {
              logger.warn("[Api] upload rejected body read failed", error)
            }
            logger.warn("[Api] upload rejected", {
              status: response.status,
              fileName: meta.fileName,
              libraryName: meta.libraryName,
              body: message,
            })
            return { kind: "rejected", message }
          }

          return { kind: "unknown", temporary: true }
      }
    }

    return { kind: "ok" }
  }

  async saveAnnotations(
    libraryId: string,
    bookId: number,
    format: string,
    annotations: CalibreAnnotation[],
  ): Promise<{ kind: "ok" } | GeneralApiProblem> {
    const response: ApiResponse<unknown> = await this.apisauce.post(
      `ajax/update_annotations?book_id=${bookId}&library_id=${encodeURIComponent(
        libraryId,
      )}&fmt=${encodeURIComponent(format)}`,
      annotations,
    )
    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }
    return { kind: "ok" }
  }

  /**
   * Sync reading position using the standard Calibre ajax endpoint.
   * This ensures compatibility with Calibre's own reader and other clients.
   */
  async syncReadingPositionFull(
    libraryId: string,
    bookId: number,
    format: string,
    posFrac: number,
    cfi: string,
  ): Promise<{ kind: "ok" } | GeneralApiProblem> {
    const body: Record<string, unknown> = {
      device: "shoin",
      cfi,
      pos_frac: posFrac,
    }
    const response: ApiResponse<unknown> = await this.apisauce.post(
      `book-set-last-read-position/${libraryId}/${bookId}/${format}`,
      body,
    )
    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }
    return { kind: "ok" }
  }

  /**
   * Get the most recent last-read position for a book from the server.
   * Returns the entry with the highest epoch (most recently read).
   */
  async getLastReadPosition(
    libraryId: string,
    bookId: number,
    format: string,
  ): Promise<{ kind: "ok"; data: LastReadPosition | null } | GeneralApiProblem> {
    const response: ApiResponse<LastReadPosition[]> = await this.apisauce.get(
      `ajax/get-last-read-position?library_id=${encodeURIComponent(
        libraryId,
      )}&book_id=${bookId}&fmt=${encodeURIComponent(format)}`,
    )
    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }
    const positions = Array.isArray(response.data) ? response.data : []
    const latest = positions.reduce<LastReadPosition | null>((best, cur) => {
      if (!best || cur.epoch > best.epoch) return cur
      return best
    }, null)
    return { kind: "ok", data: latest }
  }

  async sendBookByEmail(
    libraryId: string,
    bookId: number,
    format: string,
  ): Promise<{ kind: "ok" } | GeneralApiProblem> {
    const endpoint = `cdb/send-by-email/${bookId}/${encodeURIComponent(format)}/${libraryId}`
    const response: ApiResponse<unknown> = await this.apisauce.post(endpoint)
    if (!response.ok) {
      const problem = getGeneralApiProblem(response)
      if (problem) return problem
    }
    return { kind: "ok" }
  }
}

// Singleton instance of the API for convenience
export const api = new Api()
