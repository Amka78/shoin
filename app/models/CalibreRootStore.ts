import {
  type Instance,
  type SnapshotIn,
  type SnapshotOut,
  detach,
  flow,
  getSnapshot,
  types,
} from "mobx-state-tree"

import { lowerCaseToCamelCase } from "@/utils/convert"
import { perfLog, perfNow } from "@/utils/perf"
import {
  type ApiBookInfo,
  type ApiBookInfoCore,
  type ApiCalibreInterfaceType,
  type CategoryItemMap,
  type Children,
  type FieldMetadata,
  type MetadataType,
  type NodeItemMap,
  api,
} from "../services/api"
import {
  CategoryModel,
  ConversionJobModel,
  DateFormatModel,
  FieldMetadataModel,
  IsMultipleModel,
  type LibraryMap,
  LibraryMapModel,
  type MetadataSnapshotIn,
  NodeModel,
  type ReadingHistory,
  ReadingHistoryModel,
  SearchSettingModel,
  SortFieldModel,
  SubCategoryModel,
  VirtualLibraryModel,
} from "./calibre"
import { handleCommonApiError } from "./errors/errors"
import { withSetPropAction } from "./helpers/withSetPropAction"

/**
 * Calibre Root Information
 */
export const CalibreRootStore = types
  .model("CalibreRootStore")
  .props({
    defaultLibraryId: types.maybeNull(types.string),
    numPerPage: types.maybeNull(types.number),
    libraryMap: types.map(LibraryMapModel),
    selectedLibrary: types.maybe(types.reference(types.late(() => LibraryMapModel))),
    readingHistories: types.array(ReadingHistoryModel),
    conversionJobs: types.optional(types.array(ConversionJobModel), []),
    thumbnailRevisions: types.optional(types.map(types.number), {}),
    isFetchingMore: types.optional(types.boolean, false),
  })
  .volatile(() => ({
    // 検索リクエストの世代番号。新しい検索（searchLibrary）が始まるたびに increment する。
    // レスポンス到着時にこの値と一致しない場合は「古いリクエストのレスポンス」として破棄する。
    // 対になるリクエストが並行実行されるため、遅れて到着した古い検索結果が
    // 最新の検索結果（例: クリア後の全件表示）を上書きする競合を防ぐ。
    searchRequestSeq: 0,
    // タグブラウザ（LeftSideMenu）の再取得が必要かどうか。件数に影響する
    // フィールドの編集保存に成功したら markTagBrowserDirty() で立てる。
    // 再取得の開始時に false へ戻す（取得成功のタイミングではない点に注意）。
    tagBrowserDirty: false,
    // タグブラウザ取得の多重実行ガード。取得中に再要求が来た場合は
    // tagBrowserPending を立てて後回しにし、呼び出し側に「後でもう1回」
    // を委ねる（useLibrary のデバウンス経路で再スケジュールされる）。
    tagBrowserFetching: false,
    tagBrowserPending: false,
  }))
  .views((root) => ({
    getBookThumbnailRevision(libraryId: string, bookId: number) {
      return root.thumbnailRevisions.get(`${libraryId}:${bookId}`) ?? 0
    },
    getConversionJobsForLibrary(libraryId: string) {
      return root.conversionJobs.filter((job) => job.libraryId === libraryId)
    },
    getReadingStatus(libraryId: string, bookId: number): "reading" | "finished" | null {
      const histories = root.readingHistories.filter(
        (h) => h.libraryId === libraryId && h.bookId === bookId,
      )
      if (histories.length === 0) return null

      const allFinished = histories.every(
        (h) => h.totalPages > 0 && h.visitedPages.length >= h.totalPages,
      )

      return allFinished ? "finished" : "reading"
    },
  }))
  .actions(withSetPropAction)
  .actions((root) => ({
    initialize: flow(function* () {
      const response = yield api.initializeCalibre()
      // TEMP DIAGNOSTIC
      console.log("TEMP DIAGNOSTIC CalibreRootStore.initialize kind", (response as { kind?: string })?.kind)
      if (response.kind === "ok") {
        const data: ApiCalibreInterfaceType = response.data
        root.defaultLibraryId = data.default_library_id ?? null
        root.numPerPage = data.num_per_page ?? null

        // selectedLibraryをクリアしてからlibraryMapをクリアする。
        // libraryMap.clear()で参照先が削除されると、selectedLibraryが無効な参照を保持し、
        // その後にselectedLibraryにアクセスすると「no longer part of a state tree」エラーが発生する。
        root.selectedLibrary = undefined
        root.libraryMap.clear()
        Object.keys(data.library_map).forEach((keyName: string) => {
          root.libraryMap.set(keyName, { id: keyName })
        })

        data.recently_read_by_user?.forEach((readingInfo) => {
          const posFrac = typeof readingInfo.pos_frac === "number" ? readingInfo.pos_frac : null
          const epoch = typeof readingInfo.epoch === "number" ? readingInfo.epoch : null

          let readingHistory = root.readingHistories.find((h) => {
            return (
              h.libraryId === readingInfo.library_id &&
              h.bookId === readingInfo.book_id &&
              h.format === readingInfo.format
            )
          })
          if (readingHistory) {
            // Update server-side position if the server epoch is newer than what we have.
            if (
              posFrac !== null &&
              epoch !== null &&
              (readingHistory.serverEpoch === null ||
                readingHistory.serverEpoch === undefined ||
                epoch > readingHistory.serverEpoch)
            ) {
              readingHistory.setServerPosition(posFrac, epoch)
            }
          } else {
            readingHistory = ReadingHistoryModel.create({
              bookId: readingInfo.book_id,
              currentPage: 0,
              libraryId: readingInfo.library_id,
              format: readingInfo.format,
              serverPosFrac: posFrac,
              serverEpoch: epoch,
            })
            root.readingHistories.push(readingHistory)
          }
        })
        return true
      }
      handleCommonApiError(response)
      return false
    }),
    markTagBrowserDirty() {
      root.tagBrowserDirty = true
    },
    getTagBrowser: flow(function* () {
      // 多重実行ガード: 取得中に再要求が来たら pending を立てて後回しにする。
      // 呼び出し側（useLibrary のデバウンス再取得）が pending を見て再度スケジュールする。
      if (root.tagBrowserFetching) {
        root.tagBrowserPending = true
        return false
      }
      root.tagBrowserFetching = true
      root.tagBrowserPending = false
      // dirty は「再取得を開始した」時点で消費する。失敗しても再試行ループにはせず、
      // 次の編集で再び dirty が立つのを待つ。
      root.tagBrowserDirty = false
      try {
        const response = yield api.getTagBrowser(root.defaultLibraryId ?? "")
        if (response.kind === "ok") {
          const oldTbSnapshot = [...root.selectedLibrary!.tagBrowser]
          for (const cat of oldTbSnapshot) {
            detach(cat)
          }
          root.selectedLibrary!.tagBrowser.clear()

          const rootChildren = response.data.root.children
          rootChildren.forEach((value: Children) => {
            const category = response.data.item_map[value.id] as CategoryItemMap

            const categoryModel = CategoryModel.create({
              category: category.category as string,
              count: category.count,
              isCategory: category.is_category,
              isEditable: category.is_editable,
              isSearchable: category.is_searchable,
              name: category.name,
              tooltip: category.tooltip,
            })

            const subCategoryArray: Instance<typeof SubCategoryModel>[] = []
            value.children.forEach((subValue: Children) => {
              const subCateogy = response.data.item_map[subValue.id] as CategoryItemMap
              const subCategoryModel = SubCategoryModel.create({
                category: subCateogy.category as string,
                count: subCateogy.count,
                isCategory: subCateogy.is_category,
                isSearchable: subCateogy.is_searchable,
                name: subCateogy.name,
              })

              const nodeArray: Instance<typeof NodeModel>[] = []
              subValue.children.forEach((nodeValue: Children) => {
                const node = response.data.item_map[nodeValue.id] as NodeItemMap

                const nodeModel = NodeModel.create({
                  avgRating: node.avg_rating,
                  count: node.count,
                  id: node.id,
                  name: node.name,
                })

                nodeArray.push(nodeModel)
              })
              subCategoryModel.setProp("children", nodeArray)
              subCategoryArray.push(subCategoryModel)
            })

            categoryModel.setProp("subCategory", subCategoryArray)
            root.selectedLibrary!.tagBrowser.push(categoryModel)
          })
          return true
        }
        handleCommonApiError(response)
        return false
      } finally {
        root.tagBrowserFetching = false
      }
    }),
    searchLibrary: flow(function* (num?: number) {
      const requestSeq = ++root.searchRequestSeq
      const requestStart = perfNow()
      root.isFetchingMore = false
      perfLog("search", "request", { seq: requestSeq, num: num ?? null })
      const response = yield api.getLibrary(
        root.selectedLibrary!.id,
        root.selectedLibrary!.searchSetting ? root.selectedLibrary!.searchSetting.query ?? "" : "",
        root.selectedLibrary!.searchSetting
          ? root.selectedLibrary!.searchSetting.sort ?? "timestamp"
          : "timestamp",
        root.selectedLibrary!.searchSetting
          ? root.selectedLibrary!.searchSetting.sortOrder ?? "desc"
          : "desc",
        root.selectedLibrary!.searchSetting?.vl,
        num,
      )
      const responseAt = perfNow()

      // この間に新しい検索が開始されている場合は、古いレスポンスとして破棄する。
      // convertSearchResult は searchSetting（query 含む）を無条件に置き換えるため、
      // 遅れて到着した古い検索結果が最新の検索（例: クリア後の全件）を上書きしてしまう。
      if (requestSeq !== root.searchRequestSeq) {
        perfLog("search", "discarded", {
          seq: requestSeq,
          currentSeq: root.searchRequestSeq,
          waitMs: Math.round((responseAt - requestStart) * 10) / 10,
        })
        return false
      }

      if (response.kind === "ok") {
        // books.clear() は使わない。convertSearchResult 内で古い books を個別に削除する。
        // React 19 の concurrent mode では、clear() による一括削除が中間 render を引き起こし、
        // 削除済みノードへの参照エラーが発生するため。
        const bookCount = response.data.search_result?.book_ids?.length ?? 0
        const convertStart = perfNow()
        convertLibraryInformation(response.data, root.selectedLibrary!)
        convertSearchResult(response.data, root.selectedLibrary!)
        perfLog("search", "converted", {
          seq: requestSeq,
          books: bookCount,
          totalNum: response.data.search_result?.total_num ?? null,
          waitMs: Math.round((responseAt - requestStart) * 10) / 10,
          convertMs: Math.round((perfNow() - convertStart) * 10) / 10,
        })

        return true
      }
      perfLog("search", "failed", {
        seq: requestSeq,
        waitMs: Math.round((perfNow() - requestStart) * 10) / 10,
      })
      handleCommonApiError(response)
      return false
    }),
    searchMoreLibrary: flow(function* () {
      const selectedLibrary = root.selectedLibrary
      if (!selectedLibrary) return false

      // Guard: prevent duplicate calls or fetching when already at end
      if (root.isFetchingMore) return false
      const totalNum = selectedLibrary.searchSetting?.totalNum ?? 0
      const offset = selectedLibrary.searchSetting?.offset ?? 0
      if (totalNum > 0 && offset >= totalNum) return false

      // 取得開始時点の検索世代を捕捉し、取得中に新しい検索が始まったら破棄する
      const requestSeq = root.searchRequestSeq
      root.isFetchingMore = true
      try {
        const response = yield api.getMoreLibrary(selectedLibrary.id, {
          offset: offset,
          query: selectedLibrary.searchSetting!.query ? selectedLibrary.searchSetting!.query : "",
          sort: selectedLibrary.searchSetting!.sort,
          sort_order: selectedLibrary.searchSetting!.sortOrder,
          vl: selectedLibrary.searchSetting!.vl ?? "",
        })

        if (requestSeq !== root.searchRequestSeq) return false

        if (response.kind === "ok") {
          convertSearchResult(response.data, selectedLibrary, true)
          return true
        }
        handleCommonApiError(response)
        return false
      } finally {
        root.isFetchingMore = false
      }
    }),
    setLibrary: (libraryId?: string) => {
      // MST resolves references by identifier at runtime; TS types don't allow direct ID assignment
      root.selectedLibrary = libraryId as unknown as typeof root.selectedLibrary
    },
    addReadingHistory: (model: ReadingHistory) => {
      root.readingHistories.push(model)
    },
    addConversionJob: (params: {
      jobId: number
      libraryId: string
      bookId: number
      bookTitle: string
      inputFormat: string
      outputFormat: string
    }) => {
      const id = `${params.libraryId}:${params.jobId}`
      const existingJob = root.conversionJobs.find((job) => job.id === id)

      if (existingJob) {
        existingJob.setProp("bookId", params.bookId)
        existingJob.setProp("bookTitle", params.bookTitle)
        existingJob.setProp("inputFormat", params.inputFormat)
        existingJob.setProp("outputFormat", params.outputFormat)
        existingJob.setProp("status", "running")
        existingJob.setProp("percent", 0)
        existingJob.setProp("message", null)
        existingJob.setProp("log", null)
        existingJob.setProp("traceback", null)
        existingJob.setProp("size", null)
        existingJob.setProp("format", null)
        existingJob.setProp("updatedAt", Date.now())
        return
      }

      const now = Date.now()
      root.conversionJobs.push({
        id,
        jobId: params.jobId,
        libraryId: params.libraryId,
        bookId: params.bookId,
        bookTitle: params.bookTitle,
        inputFormat: params.inputFormat,
        outputFormat: params.outputFormat,
        status: "running",
        percent: 0,
        message: null,
        log: null,
        traceback: null,
        size: null,
        format: null,
        createdAt: now,
        updatedAt: now,
      })
    },
    updateConversionJobRunning: (
      libraryId: string,
      jobId: number,
      percent: number,
      message: string | null = null,
    ) => {
      const job = root.conversionJobs.find((item) => item.id === `${libraryId}:${jobId}`)
      if (!job) return
      job.markRunning(percent, message)
    },
    updateConversionJobFinished: (params: {
      libraryId: string
      jobId: number
      ok: boolean
      wasAborted: boolean
      traceback: string | null
      log: string | null
      size?: number | null
      format?: string | null
    }) => {
      const job = root.conversionJobs.find(
        (item) => item.id === `${params.libraryId}:${params.jobId}`,
      )
      if (!job) return

      if (params.ok) {
        job.markDone(params.format ?? null, params.size ?? null)
        return
      }

      if (params.wasAborted) {
        job.markAborted(params.traceback, params.log)
        return
      }

      job.markFailed(params.traceback, params.log)
    },
    removeConversionJob: (libraryId: string, jobId: number) => {
      const index = root.conversionJobs.findIndex((job) => job.id === `${libraryId}:${jobId}`)
      if (index >= 0) {
        root.conversionJobs.splice(index, 1)
      }
    },
    removeReadingHistoriesByBook: (libraryId: string, bookId: number) => {
      const remainedHistories = root.readingHistories.filter((history) => {
        return !(history.libraryId === libraryId && history.bookId === bookId)
      })
      root.readingHistories.replace(remainedHistories)
    },
    bumpBookThumbnailRevision: (libraryId: string, bookId: number) => {
      const revisionKey = `${libraryId}:${bookId}`
      const currentRevision = root.thumbnailRevisions.get(revisionKey) ?? 0
      root.thumbnailRevisions.set(revisionKey, currentRevision + 1)
    },
  }))

export type CalibreRoot = Instance<typeof CalibreRootStore>
export type CalibreRootSnapshotOut = SnapshotOut<typeof CalibreRootStore>
export type CalibreRootSnapshotIn = SnapshotIn<typeof CalibreRootStore>

/** JSON 安全なスナップショット同士の深い比較（キー順は無視）。書籍ノード再利用の判定に使う。 */
function isSameSnapshot(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((value, index) => isSameSnapshot(value, b[index]))
  }
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    return false
  }
  const aRecord = a as Record<string, unknown>
  const bRecord = b as Record<string, unknown>
  const aKeys = Object.keys(aRecord)
  return (
    aKeys.length === Object.keys(bRecord).length &&
    aKeys.every((key) => isSameSnapshot(aRecord[key], bRecord[key]))
  )
}

function convertSearchResult(data: ApiBookInfoCore, selectedLibrary: LibraryMap, isAppend = false) {
  const previousSearchSetting = selectedLibrary.searchSetting
  const previousQuery = previousSearchSetting?.query ?? ""
  // detach すると selectedLibrary.searchSetting が null になるため、置換前に値を控える。
  // total_num が 0（ヒットなし）のときも 0 をそのまま使い、vl も維持する。
  const previousTotalNum = previousSearchSetting?.totalNum ?? 0
  const previousVl = previousSearchSetting?.vl ?? null

  // searchSetting: detach してから置換（HMR reaction が古いノードを参照するのを防ぐ）
  if (previousSearchSetting) detach(previousSearchSetting)

  selectedLibrary.searchSetting = SearchSettingModel.create({
    offset: data.search_result.num + data.search_result.offset,
    query: data.search_result.query ? data.search_result.query : previousQuery,
    sort: data.search_result.sort,
    sortOrder: data.search_result.sort_order,
    totalNum: data.search_result.total_num ?? previousTotalNum,
    vl: previousVl,
  })

  // 追加モードでない場合のみ、古い書籍を削除する
  if (!isAppend) {
    // React 19 の concurrent mode では、books.clear() の後に React の再 render が実行され、
    // 削除された BookModel の参照にアクセスしてエラーになる。
    // books.clear() を使わず、新しい book_ids に含まれない古い books を個別に削除する。
    const newBookIds = new Set(data.search_result.book_ids.map((id: number) => id.toString()))
    const existingKeys = Array.from(selectedLibrary.books.keys())

    // 選択中の本を detach すると safeReference が解決できなくなるため、
    // 削除前に参照を外す。すでに壊れている場合もここでリセットする。
    let selectedBookId: number | undefined
    try {
      selectedBookId = selectedLibrary.selectedBook?.id
    } catch {
      selectedLibrary.selectedBook = undefined
    }

    for (const key of existingKeys) {
      if (!newBookIds.has(key)) {
        if (selectedBookId !== undefined && key === selectedBookId.toString()) {
          selectedLibrary.selectedBook = undefined
          selectedBookId = undefined
        }
        // detach でノードを生存させたままツリーから切り離す（HMR reaction 対策）
        const node = selectedLibrary.books.get(key)
        if (node) detach(node)
        selectedLibrary.books.delete(key)
      }
    }
  }

  data.search_result.book_ids.forEach((bookId: number) => {
    const metadata = (data.metadata as unknown as Record<string, MetadataType>)[bookId]

    // MetadataModel.create を経由せずスナップショットを直接組む（create → getSnapshot の二重生成を避ける）。
    // maybeNull・array・map の各フィールドはモデル既定値（null / [] / {}）に揃えて、
    // 既存ノードの getSnapshot とキー・値の両方で比較できるようにする。
    const metaDataSnapshot: MetadataSnapshotIn = {
      sharpFixed: ((metadata as Record<string, unknown>)["#fixed"] as boolean | null) ?? null,
      authorSort: metadata.author_sort ?? null,
      authors: metadata.authors ?? [],
      formats: metadata.formats ?? [],
      lastModified: metadata.last_modified ?? null,
      series: metadata.series ?? null,
      seriesIndex: metadata.series_index ?? null,
      size: metadata.size ?? null,
      sort: metadata.sort ?? null,
      tags: metadata.tags ?? [],
      timestamp: metadata.timestamp ?? null,
      title: metadata.title ?? null,
      uuid: metadata.uuid ?? null,
      selectedFormat: null,
      rating: metadata.rating ?? null,
      languages: metadata.languages ?? [],
      langNames: metadata.lang_names ?? {},
      formatSizes: metadata.format_sizes ?? {},
      // types.maybe の cover は getSnapshot にキーが現れる（値 undefined）。
      // キー数を既存スナップショットと揃えるため明示する。
      cover: undefined,
      publisher: metadata.publisher ?? null,
      pubdate: metadata.pubdate ?? null,
      comments: metadata.comments ?? null,
      identifiers: metadata.identifiers ?? {},
      customColumns: Object.fromEntries(
        Object.keys(metadata)
          .filter((key) => key.startsWith("#") && key !== "#fixed")
          .map((key) => [lowerCaseToCamelCase(key), metadata[key]]),
      ),
    }

    const bookKey = bookId.toString()
    const existing = selectedLibrary.books.get(bookKey)
    // 内容が変わっていないノードは再利用する。強制再生成は MobX の変更通知を発火させるため
    // であり、同一内容なら通知不要。変換コストを省き、annotations 等の実行時状態も保持する。
    if (existing?.metaData && isSameSnapshot(getSnapshot(existing.metaData), metaDataSnapshot)) {
      return
    }
    // MST の map.set() は identifier が既存エントリと一致するとリコンサイル（同一ノードを返す）し、
    // MobX の reportChanged() が発火しない。detach → delete → set で新規ノード作成を強制する。
    if (existing) {
      detach(existing)
      selectedLibrary.books.delete(bookKey)
    }
    selectedLibrary.books.set(bookKey, {
      id: bookId,
      metaData: metaDataSnapshot,
    })
  })

  // 表示順は books マップの挿入順ではなく bookIds（サーバーの book_ids 順 = ソート順）で
  // 管理する。メタデータが未変更のノードは上のループで再利用されるため、ソート変更で
  // book_ids の順だけが変わってもマップの挿入順は追従しない（MST は identifier マップの
  // ノードを同一インスタンスのまま並べ替えられない）。追加読み込み時は既存の並びの後ろに足す。
  if (isAppend) {
    const existingIds = new Set(selectedLibrary.bookIds)
    for (const bookId of data.search_result.book_ids) {
      if (!existingIds.has(bookId)) {
        selectedLibrary.bookIds.push(bookId)
        existingIds.add(bookId)
      }
    }
  } else {
    selectedLibrary.bookIds.replace(data.search_result.book_ids)
  }

  if (data.sortable_fields) {
    // sortField: detach してから replace
    const newSortFields = data.sortable_fields.map((value) =>
      SortFieldModel.create({
        id: value[0],
        name: value[1],
      }),
    )
    const oldSfSnapshot = [...selectedLibrary.sortField]
    for (const sf of oldSfSnapshot) {
      detach(sf)
    }
    selectedLibrary.sortField.replace(newSortFields)
  }
}

function convertLibraryInformation(bookInfo: ApiBookInfo, libraryInfo: LibraryMap) {
  // React 19 の concurrent mode では、clear() の後に React の再 render が実行され、
  // 削除されたノードの参照にアクセスしてエラーになる。
  // array は replace() でアトミックに置き換え、map は個別に delete してから set する。
  libraryInfo.setProp("ftsEnabled", bookInfo.fts_enabled ?? false)

  // virtualLibraries: 内容が変わっていない場合は replace をスキップ（HMR reaction 対策）
  const vlKeys = Object.keys(bookInfo.virtual_libraries)
  const oldVl = libraryInfo.virtualLibraries
  const vlChanged =
    vlKeys.length !== oldVl.length ||
    vlKeys.some(
      (key, i) => oldVl[i]?.name !== key || oldVl[i]?.path !== bookInfo.virtual_libraries[key],
    )

  if (vlChanged) {
    const newVirtualLibraries = vlKeys.map((key) =>
      VirtualLibraryModel.create({
        name: key,
        path: bookInfo.virtual_libraries[key],
      }),
    )
    // for...of で MST array を反復中に detach すると配列が縮んで要素がスキップされるため、
    // 先にスナップショットを撮る
    const oldVlSnapshot = [...oldVl]
    for (const vl of oldVlSnapshot) {
      detach(vl)
    }
    libraryInfo.virtualLibraries.replace(newVirtualLibraries)
  }

  // bookDisplayFields: 内容が変わっていない場合は replace をスキップ
  const newBdf = bookInfo.book_display_fields
  const oldBdf = libraryInfo.bookDisplayFields
  const bdfChanged = newBdf.length !== oldBdf.length || newBdf.some((v, i) => oldBdf[i] !== v)
  if (bdfChanged) {
    libraryInfo.bookDisplayFields.replace(newBdf)
  }

  // fieldMetadataList: map なので個別に delete してから set
  const fieldMetadataRecord = bookInfo.field_metadata as unknown as Record<string, FieldMetadata>
  const newFieldKeys = new Set(
    Object.keys(fieldMetadataRecord).map((key) => lowerCaseToCamelCase(key)),
  )
  const existingFieldKeys = Array.from(libraryInfo.fieldMetadataList.keys())
  for (const key of existingFieldKeys) {
    if (!newFieldKeys.has(key)) {
      const node = libraryInfo.fieldMetadataList.get(key)
      if (node) detach(node)
      libraryInfo.fieldMetadataList.delete(key)
    }
  }

  Object.keys(fieldMetadataRecord).forEach((key) => {
    const fm = fieldMetadataRecord[key]
    let display = undefined
    if (fm.display?.date_format) {
      display = DateFormatModel.create({
        dateFormat: fm.display.date_format,
      })
    }
    let isMultiple = undefined
    if (fm.is_multiple?.cache_to_list) {
      isMultiple = IsMultipleModel.create({
        cacheToList: fm.is_multiple.cache_to_list as string,
        listToUi: fm.is_multiple.list_to_ui as string | null,
        uiToList: fm.is_multiple.ui_to_list as string | null,
      })
    }
    const fieldMetadata = FieldMetadataModel.create({
      categorySort: fm.category_sort,
      column: fm.column,
      datatype: fm.datatype,
      display: display,
      isMultiple: isMultiple,
      isCategory: fm.is_category,
      isCsp: fm.is_csp,
      isCustom: fm.is_custom,
      isEditable: fm.is_editable,
      kind: fm.kind,
      label: lowerCaseToCamelCase(fm.label),
      linkColumn: fm.link_column,
      name: fm.name,
      recIndex: fm.rec_index,
      searchTerms: fm.search_terms,
      table: fm.table,
    })
    libraryInfo.fieldMetadataList.set(lowerCaseToCamelCase(key), fieldMetadata)
  })
}

export type { LibraryMap }
