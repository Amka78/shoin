import type { TocItem } from "@/components/Modals/Types"
import { useElectrobunModal } from "@/hooks/useElectrobunModal"
import { useStores } from "@/models"
import type { LibraryMap } from "@/models/CalibreRootStore"
import { type ClientSetting, ClientSettingModel } from "@/models/calibre"
import type { MetadataSnapshotIn } from "@/models/calibre"
import { api } from "@/services/api"
import type { BookReadingStyleType } from "@/type/types"
import { isCalibreHtmlViewerFormat, isCalibreSerializedHtmlPath } from "@/utils/calibreHtmlViewer"
import { generateCfiForPage, generateCfiForSpineLocation } from "@/utils/cfi"
import { logger } from "@/utils/logger"
import { hasNamedTocEntries } from "@/utils/toc"
import {
  buildSpinePageOffsets,
  estimateSpinePageCounts,
  mapDisplayPageToSpineLocation,
  mapProgressFractionToDisplayPage,
  mapProgressFractionToSpineLocation,
  mapSpineLocationToProgressFraction,
  getEffectiveSpinePageCount,
  normalizeStoredSpinePageCounts,
} from "@/utils/textBookPagination"
import { File as ExpoFile } from "expo-file-system"
import { useEffect, useMemo, useRef, useState } from "react"
import { useConvergence } from "../../hooks/useConvergence"

const SYNC_DEBOUNCE_MS = 1000

/**
 * Convert a Blob to a data URL string.
 * Uses FileReader when available (browser), falls back to manual btoa for
 * test environments (bun).
 */
export async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== "undefined") {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(reader.result as string)
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
  }

  // Fallback for environments without FileReader (e.g., bun tests)
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  const chunkSize = 8192
  let binary = ""
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length))
    binary += String.fromCharCode.apply(null, Array.from(chunk))
  }
  return `data:${blob.type || "application/octet-stream"};base64,${btoa(binary)}`
}

function inferImageMimeTypeFromPath(path: string): string | null {
  const normalizedPath = path.toLowerCase()

  if (normalizedPath.endsWith(".png")) return "image/png"
  if (normalizedPath.endsWith(".jpg") || normalizedPath.endsWith(".jpeg")) return "image/jpeg"

  return null
}

const runOnNextFrame = (callback: () => void) => {
  if (typeof requestAnimationFrame === "function") {
    return requestAnimationFrame(() => {
      callback()
    })
  }

  return setTimeout(callback, 0) as unknown as number
}

const cancelScheduledFrame = (id: number) => {
  if (typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(id)
    return
  }

  clearTimeout(id)
}

// pageDirection は「次のページがどちら側にあるか」を表す。"left" = 右開き(RTL)。
// 向きが不明（null）な場合は本アプリの主用途に合わせて右開きを既定にする。
const getDefaultPageDirection = (pageProgressionDirection: "rtl" | "ltr" | null | undefined) => {
  return pageProgressionDirection === "ltr" ? "right" : "left"
}

/**
 * 再開プロンプトの状態をモジュールスコープで保持する（コンポーネントのマウントをまたいで共有）。
 *
 * Android ではナビゲーションスタックに重複した Viewer ルートが残ることがあり（シリーズ遷移や
 * 状態復元後に ViewerScreen が Library を push する経路）、同じ本の ViewerScreen が複数
 * マウントされた状態で並走する。各マウントが独立した useRef を持つと全インスタンスが
 * 再開ダイアログを開いてしまい、react-native-modalfy が同名モーダルを積み重ねて
 * 「ダイアログが2度表示される」問題になる。
 * このモジュール状態により、同一キーのプロンプトは1つのインスタンスだけが開き、
 * 残りのインスタンスは結果（受け入れ/拒否）を反映する。
 */
type ResumePromptState =
  | { key: string; status: "pending"; opened: boolean; openedAt: number }
  | { key: string; status: "accepted" | "declined" }
let resumePromptState: ResumePromptState | undefined = undefined

/** テスト用: モジュール状態をリセットする。 */
export function resetResumePromptForTests() {
  resumePromptState = undefined
}

/** モーダルを閉じる操作（Android のハードウェアバック等）で onCancelPress が呼ばれずに
 *  閉じられたとみなすための閾値。開いた直後の spurious な再レンダーと区別する。 */
const RESUME_PROMPT_CLOSED_SILENTLY_MS = 750

export function useViewer() {
  const { calibreRootStore } = useStores()
  const modal = useElectrobunModal()

  const [showMenu, setShowMenu] = useState(false)
  const [initialPage, setInitialPage] = useState(0)
  const [viewerReady, setViewerReady] = useState(false)
  const handledRatingPromptKeyRef = useRef<string | undefined>(undefined)
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const resumePageRef = useRef<number>(0)

  const convergenceHook = useConvergence()

  const orientation = convergenceHook.orientation
  const selectedLibrary = calibreRootStore.selectedLibrary
  const selectedLibraryId = selectedLibrary?.id
  const selectedBook = selectedLibrary?.selectedBook

  // Reading history and format management
  const selectedFormat = selectedBook?.metaData?.selectedFormat
  const isHtmlViewerFormat = isCalibreHtmlViewerFormat(selectedFormat)
  const normalizedSelectedFormat = selectedFormat?.toUpperCase()
  const histories = useMemo(
    () =>
      selectedBook && selectedLibraryId
        ? calibreRootStore.readingHistories.filter((value) => {
            return value.bookId === selectedBook.id && value.libraryId === selectedLibraryId
          })
        : [],
    [selectedBook, selectedLibraryId, calibreRootStore.readingHistories],
  )

  const history = useMemo(() => {
    return selectedBook
      ? histories.find((value) => {
          return (
            normalizedSelectedFormat !== null &&
            normalizedSelectedFormat !== undefined &&
            value.format.toUpperCase() === normalizedSelectedFormat
          )
        }) ?? (!normalizedSelectedFormat ? histories[histories.length - 1] : undefined)
      : undefined
  }, [selectedBook, histories, normalizedSelectedFormat])

  // Update selected format if needed
  useEffect(() => {
    if (selectedBook && !selectedFormat && history?.format) {
      selectedBook.metaData?.setProp("selectedFormat", history.format)
    }
  }, [history?.format, selectedBook, selectedFormat])

  // The book spine/path list is the authoritative page source for the viewer.
  // Cached paths are only optional render replacements for image-based formats.
  const cachedPathList = history?.cachedPath?.length ? history.cachedPath : undefined
  const htmlSpineCount = selectedBook?.path.length ?? 0
  const htmlSpineLengths =
    isHtmlViewerFormat && selectedBook ? selectedBook.spineItemLengths.slice() : []
  const storedTextSpinePageCounts = normalizeStoredSpinePageCounts(
    htmlSpineCount,
    isHtmlViewerFormat && history?.textSpinePageCounts ? history.textSpinePageCounts.slice() : [],
  )
  const estimatedHtmlPageCounts = estimateSpinePageCounts(
    htmlSpineCount,
    storedTextSpinePageCounts,
    htmlSpineLengths,
  )
  const estimatedHtmlTotalPages = buildSpinePageOffsets(
    htmlSpineCount,
    estimatedHtmlPageCounts,
  ).totalPages
  const availablePageCount =
    selectedBook?.path.length && selectedBook.path.length > 0
      ? isHtmlViewerFormat
        ? estimatedHtmlTotalPages
        : selectedBook.path.length
      : cachedPathList?.length ?? 0

  // Create prompt key for resume reading logic
  const promptKey =
    selectedBook && selectedLibrary
      ? `${selectedLibrary.id}:${selectedBook.id}:${history?.format ?? ""}`
      : ""

  // Compute the best resume page: prefer local currentPage, fall back to server pos_frac.
  // Text books use manifest spine lengths plus persisted per-spine page counts so that
  // books with multi-page spine items restore to a stable estimated location.
  const htmlResumeLocation =
    isHtmlViewerFormat &&
    history &&
    history.currentPage <= 0 &&
    typeof history.serverPosFrac === "number" &&
    history.serverPosFrac > 0
      ? mapProgressFractionToSpineLocation(history.serverPosFrac, htmlSpineCount, htmlSpineLengths)
      : null
  const serverEstimatedPage =
    history &&
    history.currentPage <= 0 &&
    typeof history.serverPosFrac === "number" &&
    history.serverPosFrac > 0
      ? isHtmlViewerFormat
        ? mapProgressFractionToDisplayPage(
            history.serverPosFrac,
            htmlSpineCount,
            storedTextSpinePageCounts,
            htmlSpineLengths,
          )
        : Math.round(history.serverPosFrac * (availablePageCount - 1))
      : -1

  // Handle resume reading prompt.
  //
  // NOTE: The prompt state lives at module scope (resumePromptState), not in a
  // useRef, because duplicate Viewer routes can stay mounted simultaneously on
  // Android (see the type comment above). A component-local ref would let every
  // mounted instance open its own resume dialog and modalfy would stack them.
  useEffect(() => {
    if (viewerReady) {
      return
    }

    // Local progress: history exists AND currentPage > 0 (page 0 means not yet started)
    const hasLocalProgress = history !== undefined && history.currentPage > 0
    // Server progress: serverPosFrac > 0 when currentPage is 0 or not set
    // Note: serverEstimatedPage > 0 (not >= 0) because page 0 means "not yet started"
    const hasServerProgress = isHtmlViewerFormat
      ? htmlResumeLocation !== null
      : serverEstimatedPage > 0

    if (!hasLocalProgress && !hasServerProgress) {
      resumePromptState = undefined
      setInitialPage(0)
      setViewerReady(true)
      logger.debug("No reading history or at first page, starting from the beginning", {
        promptKey,
      })
      return
    }

    const maxPage = Math.max(availablePageCount - 1, 0)
    const resumePage = hasLocalProgress
      ? Math.max(0, Math.min(history?.currentPage ?? 0, maxPage))
      : Math.max(0, Math.min(serverEstimatedPage, maxPage))

    // A different book/format than the one currently prompted is now the subject.
    if (resumePromptState !== undefined && resumePromptState.key !== promptKey) {
      resumePromptState = undefined
    }

    if (resumePromptState === undefined) {
      resumePromptState = { key: promptKey, status: "pending", opened: false, openedAt: 0 }
    }

    if (resumePromptState.status !== "pending") {
      // Another instance already answered the prompt for this key: mirror the outcome.
      logger.debug("Resume prompt already resolved, applying outcome", {
        promptKey,
        status: resumePromptState.status,
        resumePage,
      })
      setInitialPage(resumePromptState.status === "accepted" ? resumePage : 0)
      setViewerReady(true)
      return
    }

    if (resumePromptState.opened && modal.currentModal === null) {
      // The dialog was closed without answering (e.g. Android hardware back or
      // backdrop press), which never fires onCancelPress. Treat it as declining.
      if (Date.now() - resumePromptState.openedAt > RESUME_PROMPT_CLOSED_SILENTLY_MS) {
        logger.debug("Resume dialog closed without answer, starting from the beginning", {
          promptKey,
        })
        resumePromptState = { key: promptKey, status: "declined" }
        setInitialPage(0)
        setViewerReady(true)
        return
      }
    }

    if (resumePromptState.opened) {
      // The prompt for this key is already showing; wait for its outcome.
      return
    }

    logger.debug("Prompting user to resume reading", {
      promptKey,
      hasLocalProgress,
      hasServerProgress,
      resumePage,
      serverEstimatedPage,
      localCurrentPage: history?.currentPage,
    })

    // Store in ref so callbacks always use the latest value
    resumePageRef.current = resumePage

    let secondFrame: number | undefined
    const firstFrame = runOnNextFrame(() => {
      secondFrame = runOnNextFrame(() => {
        // Only the first instance that reaches this point may open the dialog.
        const current = resumePromptState
        const shouldOpen =
          current !== undefined &&
          current.key === promptKey &&
          current.status === "pending" &&
          !current.opened
        if (!shouldOpen || !current) {
          return
        }

        current.opened = true
        current.openedAt = Date.now()
        try {
          modal.openModal("ConfirmModal", {
            titleTx: "modal.resumeReadingConfirmModal.title",
            messageTx: "modal.resumeReadingConfirmModal.message",
            okTx: "common.yes",
            cancelTx: "common.no",
            onOKPress: () => {
              logger.debug("User chose to resume reading", { promptKey, resumePage })
              resumePromptState = { key: promptKey, status: "accepted" }
              setInitialPage(resumePageRef.current)
              setViewerReady(true)
            },
            onCancelPress: () => {
              resumePromptState = { key: promptKey, status: "declined" }
              setInitialPage(0)
              setViewerReady(true)
            },
          })
        } catch (error) {
          // ダイアログを開けないまま viewerReady が false に固定されると
          // ビューアが黒画面のまま復帰できなくなるため、先頭ページで開く。
          logger.warn("Failed to open the resume dialog, starting from the beginning", {
            promptKey,
            error,
          })
          resumePromptState = { key: promptKey, status: "declined" }
          setInitialPage(0)
          setViewerReady(true)
        }
      })
    })

    return () => {
      cancelScheduledFrame(firstFrame)
      if (secondFrame !== undefined) {
        cancelScheduledFrame(secondFrame)
      }
    }
  }, [
    availablePageCount,
    history,
    history?.currentPage,
    history?.serverPosFrac,
    htmlResumeLocation,
    isHtmlViewerFormat,
    modal,
    promptKey,
    serverEstimatedPage,
    viewerReady,
  ])

  // Client setting management
  let tempClientSetting = selectedBook
    ? selectedLibrary?.clientSetting?.find((value) => {
        return value.id === selectedBook.id
      })
    : undefined

  if (selectedBook && !tempClientSetting) {
    const defaultPageDirection = getDefaultPageDirection(selectedBook.pageProgressionDirection)
    tempClientSetting = ClientSettingModel.create({
      id: selectedBook.id,
      verticalReadingStyle: "singlePage",
      verticalPageDirection: defaultPageDirection,
      horizontalReadingStyle: "facingPageWithTitle",
      horizontalPageDirection: defaultPageDirection,
    })
  }

  const pageDirection = tempClientSetting
    ? orientation === "horizontal"
      ? tempClientSetting.horizontalPageDirection
      : tempClientSetting.verticalPageDirection
    : getDefaultPageDirection(selectedBook?.pageProgressionDirection)

  const readingStyle = tempClientSetting
    ? orientation === "horizontal"
      ? tempClientSetting.horizontalReadingStyle
      : tempClientSetting.verticalReadingStyle
    : "singlePage"

  const onSetBookReadingStyle = (style: BookReadingStyleType) => {
    if (tempClientSetting && selectedBook && selectedLibrary) {
      tempClientSetting.setProp(`${orientation}ReadingStyle`, style)
      updateClientSetting(selectedLibrary, selectedBook.id, tempClientSetting)
    }
  }

  const onSetPageDirection = (pageDirection: "left" | "right") => {
    if (tempClientSetting && selectedBook && selectedLibrary) {
      tempClientSetting.setProp(`${orientation}PageDirection`, pageDirection)
      updateClientSetting(selectedLibrary, selectedBook.id, tempClientSetting)
    }
  }

  const onPageChange = async (
    page: number,
    totalPagesForFraction?: number,
    textSpinePageCounts?: number[],
    textSpineLocation?: {
      spineIndex: number
      pageInSpine: number
      estimatedSpinePageCounts: number[]
    },
  ) => {
    if (!selectedBook || !selectedLibraryId || !history) {
      return
    }

    if (isHtmlViewerFormat && textSpinePageCounts) {
      const normalizedPageCounts = normalizeStoredSpinePageCounts(
        selectedBook.path.length,
        textSpinePageCounts,
      )
      const currentStoredCounts = history.textSpinePageCounts.slice()
      const pageCountsChanged =
        currentStoredCounts.length !== normalizedPageCounts.length ||
        currentStoredCounts.some((pageCount, index) => pageCount !== normalizedPageCounts[index])

      if (pageCountsChanged) {
        history.setTextSpinePageCounts(normalizedPageCounts)
      }
    }

    // Skip if page hasn't changed (avoid redundant API calls)
    if (history.currentPage === page) {
      return
    }

    // TEMP DIAGNOSTIC: リサイズでページが切り替わる原因の特定用。確認後に削除予定。
    logger.debug("[viewer-page] change", { page, previous: history.currentPage })

    // Always update local currentPage
    history.setCurrentPage(page)

    // Track visited pages for reading status derivation
    const totalPagesForHistory =
      (totalPagesForFraction ?? availablePageCount ?? selectedBook.path.length) || 1
    if (history.totalPages === 0 || history.totalPages !== totalPagesForHistory) {
      history.setTotalPages(totalPagesForHistory)
    }
    history.addVisitedPage(page)

    // Compute position fraction and schedule server sync
    // For TextBook formats, use spine-length-aware fraction and spine-anchored CFI.
    const totalPages =
      (totalPagesForFraction ?? availablePageCount ?? selectedBook.path.length) || 1
    let posFrac = totalPages > 1 ? page / (totalPages - 1) : 0
    let cfi = generateCfiForPage(page)

    if (isHtmlViewerFormat && selectedBook.path.length > 0) {
      const normalizedCounts = normalizeStoredSpinePageCounts(
        selectedBook.path.length,
        textSpineLocation?.estimatedSpinePageCounts ?? textSpinePageCounts ?? [],
      )
      const fallbackLocation = mapDisplayPageToSpineLocation(
        page,
        selectedBook.path.length,
        normalizedCounts,
      )
      const resolvedLocation = textSpineLocation ?? {
        ...fallbackLocation,
        estimatedSpinePageCounts: normalizedCounts,
      }
      const spinePageCount = getEffectiveSpinePageCount(
        normalizedCounts,
        resolvedLocation.spineIndex,
      )
      const progressInSpine =
        spinePageCount <= 1
          ? 0
          : Math.max(0, Math.min(resolvedLocation.pageInSpine / (spinePageCount - 1), 1))

      posFrac = mapSpineLocationToProgressFraction(
        {
          spineIndex: resolvedLocation.spineIndex,
          progressInSpine,
        },
        selectedBook.path.length,
        selectedBook.spineItemLengths.slice(),
      )
      cfi = generateCfiForSpineLocation(resolvedLocation.spineIndex, progressInSpine)
    }

    const epoch = Math.floor(Date.now() / 1000)
    history.setServerPosition(posFrac, epoch)

    // Debounce server sync to avoid excessive API calls during rapid page turns
    clearTimeout(syncTimerRef.current)
    syncTimerRef.current = setTimeout(() => {
      // Sync with both the legacy endpoint (app-internal) and the standard Calibre endpoint.
      Promise.all([
        api
          .syncReadingPositionFull(selectedLibraryId, selectedBook.id, history.format, posFrac, cfi)
          .catch((err) => logger.warn("Failed to sync reading position (standard)", err)),
      ])
    }, SYNC_DEBOUNCE_MS)
  }

  // Flush pending position sync when viewer unmounts
  useEffect(() => {
    return () => {
      if (syncTimerRef.current !== undefined) {
        clearTimeout(syncTimerRef.current)
        syncTimerRef.current = undefined
      }
    }
  }, [])

  // Send initial position to server when viewer becomes ready
  useEffect(() => {
    if (!viewerReady || !selectedBook || !selectedLibraryId || !history) {
      return
    }

    // Skip initial sync for HTML viewer formats (TextBook) because the actual page count
    // is unknown until spinePageCounts are loaded. The onPageChange callback will sync
    // the position once page counts are available.
    if (isHtmlViewerFormat) {
      return
    }

    const currentPage = history.currentPage ?? initialPage ?? 0
    const totalPages = selectedBook.path.length || 1
    const posFrac = totalPages > 1 ? currentPage / (totalPages - 1) : 0
    const epoch = Math.floor(Date.now() / 1000)
    const cfi = generateCfiForPage(currentPage)

    history.setServerPosition(posFrac, epoch)

    // Sync initial position to server without debounce
    api
      .syncReadingPositionFull(selectedLibraryId, selectedBook.id, history.format, posFrac, cfi)
      .catch((err) => logger.warn("Failed to sync initial reading position (standard)", err))
  }, [viewerReady, selectedBook, selectedLibraryId, history, initialPage, isHtmlViewerFormat])

  const onLastPage = () => {
    if (!selectedBook || !selectedLibrary) {
      return
    }

    if (handledRatingPromptKeyRef.current === promptKey) {
      return
    }

    handledRatingPromptKeyRef.current = promptKey
    modal.openModal("ViewerRatingModal", {
      initialRating: selectedBook.metaData?.rating ?? 0,
      onSubmit: async (rating: number) => {
        const result = await selectedBook.update(
          selectedLibrary.id,
          { rating } as Partial<MetadataSnapshotIn>,
          ["rating"],
        )

        if (!result) {
          modal.openModal("ErrorModal", {
            titleTx: "common.error",
            message: "Failed to update rating.",
          })
        }
      },
    })
  }

  const onSetCoverByPage = async (page: number) => {
    if (!selectedBook || !selectedLibrary) {
      logger.warn("[onSetCoverByPage] No selectedBook or selectedLibrary")
      return false
    }

    const selectedFormat = selectedBook.metaData?.selectedFormat
    const hash = selectedBook.hash
    const size = selectedBook.metaData?.formatSizes?.get(selectedFormat ?? "") ?? 0

    // Use the same source path resolution as ViewerScreen:
    // cachedPathList first, then selectedBook.path as fallback for image-based formats.
    const sourcePath = cachedPathList?.[page] ?? selectedBook.path?.[page]

    if (!sourcePath || !selectedFormat) {
      logger.warn("[onSetCoverByPage] Missing sourcePath/format", {
        sourcePath,
        selectedFormat,
        bookPathLength: selectedBook.path?.length,
        cachedPathListLength: cachedPathList?.length,
      })
      modal.openModal("ErrorModal", {
        titleTx: "common.error",
        messageTx: "viewerMenu.failedToUpdateCover",
      })
      return false
    }

    // HTML spine paths (AZW3 / KF8 / text-based formats) are not images — cannot use as cover
    if (isCalibreSerializedHtmlPath(sourcePath)) {
      logger.warn("[onSetCoverByPage] Page is HTML, not an image", { sourcePath })
      modal.openModal("ErrorModal", {
        titleTx: "common.error",
        messageTx: "viewerMenu.failedToUpdateCover",
      })
      return false
    }

    const setCover = async (): Promise<boolean> => {
      const isLocalFileUri = sourcePath.startsWith("file://")
      const isFullUrl = sourcePath.startsWith("http://") || sourcePath.startsWith("https://")
      let blob: Blob
      let responseContentType: string | null = null

      if (isLocalFileUri) {
        logger.debug("[onSetCoverByPage] Reading local cached file", { sourcePath })
        blob = new ExpoFile(sourcePath)
      } else {
        if (hash === null || hash === undefined) {
          logger.warn("[onSetCoverByPage] Missing hash for remote source path", {
            sourcePath,
            selectedFormat,
          })
          modal.openModal("ErrorModal", {
            titleTx: "common.error",
            messageTx: "viewerMenu.failedToUpdateCover",
          })
          return false
        }

        // cachedPathList entries on web are already full URLs (http://…) and may still
        // point at the original Calibre origin; normalize them to the proxy.
        // selectedBook.path entries are relative paths that need getBookFileUrl.
        const coverSourceUrl = isFullUrl
          ? api.toRequestUrl(sourcePath)
          : api.getBookFileUrl(
              selectedBook.id,
              selectedFormat,
              size,
              hash,
              sourcePath,
              selectedLibrary.id,
            )
        logger.debug("[onSetCoverByPage] Fetching image", { coverSourceUrl })

        const sourceResponse = await api.fetchWithAuth(coverSourceUrl, { method: "GET" })
        responseContentType = sourceResponse.headers.get("content-type")
        logger.debug("[onSetCoverByPage] Fetch response", {
          ok: sourceResponse.ok,
          status: sourceResponse.status,
          contentType: responseContentType,
        })

        if (!sourceResponse.ok) {
          logger.warn("[onSetCoverByPage] Image fetch failed", {
            status: sourceResponse.status,
          })
          modal.openModal("ErrorModal", {
            titleTx: "common.error",
            messageTx: "viewerMenu.failedToUpdateCover",
          })
          return false
        }

        blob = await sourceResponse.blob()
      }

      const blobType = (
        blob.type ||
        responseContentType ||
        inferImageMimeTypeFromPath(sourcePath) ||
        ""
      ).toLowerCase()
      logger.debug("[onSetCoverByPage] Blob obtained", {
        size: blob.size,
        type: blobType,
      })

      if (blob.size === 0) {
        logger.warn("[onSetCoverByPage] Empty blob")
        modal.openModal("ErrorModal", {
          titleTx: "common.error",
          messageTx: "viewerMenu.failedToUpdateCover",
        })
        return false
      }

      // Verify the response is actually an image
      if (
        !blobType.includes("image/png") &&
        !blobType.includes("image/jpeg") &&
        !blobType.includes("image/jpg")
      ) {
        logger.warn("[onSetCoverByPage] Not an image", { blobType })
        modal.openModal("ErrorModal", {
          titleTx: "common.error",
          messageTx: "viewerMenu.failedToUpdateCover",
        })
        return false
      }

      // 2) Try binary upload via cdb/set-cover (uses apisauce/axios auth)
      logger.debug("[onSetCoverByPage] Trying setCoverBinary (cdb/set-cover)")
      const binaryResult = await api.setCoverBinary(selectedLibrary.id, selectedBook.id, blob)
      if (binaryResult.kind === "ok") {
        calibreRootStore.bumpBookThumbnailRevision(selectedLibrary.id, selectedBook.id)
        logger.debug("[onSetCoverByPage] setCoverBinary succeeded")
        return true
      }
      logger.warn("[onSetCoverByPage] setCoverBinary failed, trying data URL fallback", {
        kind: binaryResult.kind,
      })

      // 3) Fallback: convert to data URL and use cdb/set-fields (same path as BookEditScreen)
      const dataUrl = await blobToDataUrl(blob)
      logger.debug("[onSetCoverByPage] Data URL ready", {
        length: dataUrl.length,
        prefix: dataUrl.slice(0, 40),
      })

      const updateSuccess: boolean = await selectedBook.update(
        selectedLibrary.id,
        { cover: dataUrl } as MetadataSnapshotIn,
        ["cover"],
      )

      if (updateSuccess) {
        calibreRootStore.bumpBookThumbnailRevision(selectedLibrary.id, selectedBook.id)
        logger.debug("[onSetCoverByPage] update via set-fields succeeded")
        return true
      }

      logger.warn("[onSetCoverByPage] Both approaches failed")
      modal.openModal("ErrorModal", {
        titleTx: "common.error",
        messageTx: "viewerMenu.failedToUpdateCover",
      })
      return false
    }

    try {
      return await setCover()
    } catch (error) {
      logger.error("[onSetCoverByPage] Unexpected error", error)
      modal.openModal("ErrorModal", {
        titleTx: "common.error",
        messageTx: "viewerMenu.failedToUpdateCover",
      })
      return false
    }
  }

  const onManageMenu = () => {
    setShowMenu((currentValue) => !currentValue)
  }

  const manifestToc = (selectedBook?.manifestToc as TocItem | null | undefined) ?? null
  const toc: TocItem | null = hasNamedTocEntries(manifestToc) ? manifestToc : null

  const goToTocEntry = (dest: string): number => {
    if (!selectedBook) return 0
    const destPath = dest.split("#")[0]
    const idx = selectedBook.path.findIndex(
      (p) =>
        p === dest ||
        p === destPath ||
        p.endsWith(`/${destPath}`) ||
        p.endsWith(`/${dest}`) ||
        p.includes(destPath),
    )
    return idx >= 0 ? idx : 0
  }

  return {
    orientation,
    onSetBookReadingStyle,
    onSetPageDirection,
    onManageMenu,
    readingStyle,
    pageDirection,
    showMenu,
    initialPage,
    resumeSpineLocation: htmlResumeLocation,
    textSpinePageCounts: storedTextSpinePageCounts,
    viewerReady,
    cachedPathList,
    selectedBook,
    selectedLibrary,
    onPageChange,
    onLastPage,
    onSetCoverByPage,
    toc,
    goToTocEntry,
  }
}

function updateClientSetting(
  selectedLibrary: LibraryMap,
  libraryId: number,
  clientSetting: ClientSetting,
) {
  const storedClientSetting = selectedLibrary.clientSetting.find((value) => {
    return value.id === libraryId
  })

  if (!storedClientSetting) {
    const array = selectedLibrary.clientSetting.slice()

    array.push(clientSetting)
    selectedLibrary.setProp("clientSetting", array)
  }
}
