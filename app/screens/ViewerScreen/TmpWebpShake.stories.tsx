import { RootStoreModel } from "@/models"
import { ViewerScreen } from "@/screens/ViewerScreen/ViewerScreen"
import { ScreenContainer } from "../../../.storybook/stories/screens/ScreenContainer"
import type { Meta, StoryObj } from "@storybook/react"
import { useWindowDimensions } from "react-native"

// ============================================================
// Temporary investigation story: JPEG vs WebP page images
// ============================================================

function createImageDataUrl(kind: string, width: number, height: number, pageIdx: number) {
  const canvas = document.createElement("canvas")
  // "webp-padded" = converter rounded an odd width up to even
  const w = kind === "webp-padded" && width % 2 === 1 ? width + 1 : width
  canvas.width = w
  canvas.height = height
  const ctx = canvas.getContext("2d")!
  ctx.fillStyle = "#546e7a"
  ctx.fillRect(0, 0, w, height)
  ctx.fillStyle = "#fff"
  for (let i = 0; i < 24; i++) {
    ctx.fillRect((i * 151) % w, (i * 89) % height, 37, 19)
  }
  ctx.font = "30px sans-serif"
  ctx.fillStyle = "#000"
  ctx.fillText(`Page ${pageIdx}`, 30, 60)
  const mime = kind === "jpeg" ? "image/jpeg" : "image/webp"
  return canvas.toDataURL(mime, 0.92)
}

function createImagePaths(kind: string, width: number, height: number, count: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    createImageDataUrl(kind, width, height, i + 1),
  )
}

function createImageRootStore(kind: string, paths: string[]) {
  return RootStoreModel.create({
    authenticationStore: {
      token: "dXNlcjpwYXNz",
      userId: "user",
      password: "pass",
    },
    calibreRootStore: {
      defaultLibraryId: "library-1",
      numPerPage: 20,
      libraryMap: {
        "library-1": {
          id: "library-1",
          books: {
            "1": {
              id: 1,
              metaData: {
                sharpFixed: null,
                authorSort: null,
                authors: ["Sample Author"],
                formats: ["CBZ"],
                lastModified: null,
                seriesIndex: null,
                size: 123456,
                sort: null,
                tags: [],
                timestamp: null,
                title: "WebpShake Book",
                uuid: `sample-uuid-${kind}`,
                selectedFormat: "CBZ",
                rating: null,
                languages: ["en"],
                langNames: { en: "English" },
                formatSizes: { CBZ: 123456 },
                cover: undefined,
              },
              path: paths,
              hash: 1,
              pageProgressionDirection: "ltr",
            },
          },
          searchSetting: {
            offset: 0,
            query: "",
            sort: "title",
            sortOrder: "asc",
            totalNum: 1,
            vl: null,
          },
          sortField: [
            { id: "title", name: "Title" },
            { id: "authors", name: "Author" },
          ],
          tagBrowser: [],
          clientSetting: [],
          bookDisplayFields: [],
          fieldMetadataList: {},
          selectedBook: 1,
          virtualLibraries: [],
        },
      },
      selectedLibrary: "library-1",
      readingHistories: [
        {
          libraryId: "library-1",
          bookId: 1,
          format: "CBZ",
          currentPage: 0,
          cachedPath: paths,
        },
      ],
    },
  })
}

function TmpWebpShakeWrapper({ kind, pageCount }: { kind: string; pageCount: number }) {
  const { width, height } = useWindowDimensions()
  const paths = createImagePaths(
    kind,
    Math.max(1, Math.round(width)),
    Math.max(1, Math.round(height)),
    pageCount,
  )
  const rootStore = createImageRootStore(kind, paths)

  return (
    <ScreenContainer
      rootStore={rootStore}
      stackScreen={{
        name: "Viewer",
        story: () => <ViewerScreen />,
      }}
    />
  )
}

export default {
  title: "Screens/ViewerScreen/TmpWebpShake",
  component: TmpWebpShakeWrapper,
  args: { kind: "webp", pageCount: 8 },
  parameters: {
    notes: "TEMP investigation: JPEG vs WebP page-image scroll geometry",
  },
} as Meta<typeof TmpWebpShakeWrapper>

type Story = StoryObj<typeof TmpWebpShakeWrapper>

// ============================================================
// Measurement play: detects scroll geometry facts and oscillation
// ============================================================
declare global {
  interface Window {
    __shake: Record<string, unknown>
  }
}

function findScroller(root: HTMLElement): HTMLElement | null {
  const all = Array.from(root.querySelectorAll<HTMLElement>("*"))
  for (const el of all) {
    const cs = getComputedStyle(el)
    if (cs.overflowX === "auto" && el.scrollWidth > el.clientWidth && el.scrollHeight <= el.clientHeight + 1) {
      return el
    }
  }
  return null
}

async function measureAndReport(canvasElement: HTMLElement, kind: string) {
  // wait for page images to decode
  let imgs: HTMLImageElement[] = []
  for (let i = 0; i < 30; i++) {
    imgs = Array.from(canvasElement.querySelectorAll<HTMLImageElement>("img"))
    if (imgs.length > 0 && imgs.every((im) => im.complete)) break
    await new Promise((r) => setTimeout(r, 100))
  }

  const scroller = findScroller(canvasElement)
  if (!scroller) {
    throw new Error(JSON.stringify({ kind, error: "scroller not found" }))
  }

  const cellEls = Array.from(scroller.children)
  const initial = {
    kind,
    imgs: imgs.map((im) => ({
      src: (im.src || "").slice(0, 40),
      natural: im.naturalWidth + "x" + im.naturalHeight,
      renderedW: im.getBoundingClientRect().width,
      renderedH: im.getBoundingClientRect().height,
      styleW: im.style.width,
      styleH: im.style.height,
    })),
    scroller: {
      clientWidth: scroller.clientWidth,
      scrollWidth: scroller.scrollWidth,
      clientHeight: scroller.clientHeight,
      scrollHeight: scroller.scrollHeight,
    },
    cellCount: cellEls.length,
    cellWidths: cellEls.map((c) => c.getBoundingClientRect().width),
  }

  const pageSize = scroller.clientWidth
  const timeline: number[] = []
  const record = () => timeline.push(scroller.scrollLeft)

  // drive page turns by clicking the right half (PagePressable next)
  const rect = scroller.getBoundingClientRect()
  const x = rect.right - 20
  const y = rect.top + rect.height / 2

  const actions: Array<[string, () => Promise<void>]> = [
    ["wait1", async () => {}],
  ]

  // two page turns + idle observation
  const sampler = setInterval(record, 40)
  for (let turn = 0; turn < 3; turn++) {
    await new Promise((r) => setTimeout(r, 300))
    const prev = scroller.scrollLeft
    canvasElement.dispatchEvent(
      new MouseEvent("click", { bubbles: true, clientX: x, clientY: y }),
    )
    // also dispatch at the actual element under cursor if the synthetic click misses
    const target = document.elementFromPoint(x, y) as HTMLElement | null
    if (target) {
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y }))
    }
    await new Promise((r) => setTimeout(r, 900))
    timeline.push(scroller.scrollLeft)
  }
  await new Promise((r) => setTimeout(r, 2500))
  const finalSample = [...timeline]

  // jitter: consecutive samples that move back by >= 1px without a forward turn in between
  let jitter = 0
  let prevV = finalSample[0]
  for (let i = 1; i < finalSample.length; i++) {
    const cur = finalSample[i]
    if (Math.abs(cur - prevV) >= 1 && cur < prevV) jitter++
    prevV = cur
  }
  clearInterval(sampler)

  const report = {
    ...initial,
    finalScrollLeft: scroller.scrollLeft,
    pageSize,
    turns: 3,
    jitterCount: jitter,
    timelineSample: finalSample.filter((_, i) => i % 10 === 0),
    prevScrollLeftBeforeTurn: null,
  }

  ;(window as any).__shake = report
  throw new Error(JSON.stringify(report))
}

export const Webp: Story = {
  args: { kind: "webp", pageCount: 8 },
  play: async ({ canvasElement }) => {
    await measureAndReport(canvasElement as HTMLElement, "webp")
  },
}

export const Jpeg: Story = {
  args: { kind: "jpeg", pageCount: 8 },
  play: async ({ canvasElement }) => {
    await measureAndReport(canvasElement as HTMLElement, "jpeg")
  },
}

export const WebpPadded: Story = {
  args: { kind: "webp-padded", pageCount: 8 },
  play: async ({ canvasElement }) => {
    await measureAndReport(canvasElement as HTMLElement, "webp-padded")
  },
}

// ============================================================
// Remote + auth-header variants: exercise expo-image web's
// useHeaders fetch -> blob -> objectURL pipeline without a server.
// ============================================================
import { api } from "@/services/api"

declare global {
  interface Window {
    __shakeNet: {
      fetches: Record<string, number>
      failures: number
      imgLoads: number
      srcSwaps: number
    }
  }
}

const net = ((window as any).__shakeNet ??= {
  fetches: {} as Record<string, number>,
  failures: 0,
  imgLoads: 0,
  srcSwaps: 0,
})

if (!(window as any).__shakeListeners) {
  ;(window as any).__shakeListeners = true
  document.addEventListener(
    "load",
    (e) => {
      if ((e.target as HTMLElement)?.tagName === "IMG") net.imgLoads++
    },
    true,
  )
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.attributeName === "src" && (m.target as HTMLElement).tagName === "IMG") net.srcSwaps++
    }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["src"] })
}

function canvasBlob(mime: string, pageIdx: number): Promise<Blob> {
  const canvas = document.createElement("canvas")
  // portrait manga-like page, odd width
  canvas.width = 1073
  canvas.height = 1500
  const ctx = canvas.getContext("2d")!
  ctx.fillStyle = "#546e7a"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = "#fff"
  for (let i = 0; i < 40; i++) {
    ctx.fillRect((i * 151) % canvas.width, (i * 89) % canvas.height, 37, 19)
  }
  ctx.font = "40px sans-serif"
  ctx.fillStyle = "#000"
  ctx.fillText(`Page ${pageIdx}`, 40, 80)
  return new Promise((r) => canvas.toBlob((b) => r(b!), mime, 0.92))
}

if (!(window as any).__shakeFetchMock) {
  ;(window as any).__shakeFetchMock = true
  const originalFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith("https://fake.test/")) {
      return originalFetch(input, init)
    }
    const n = (window as any).__shakeNet
    n.fetches[url] = (n.fetches[url] ?? 0) + 1
    const u = new URL(url)
    const failOnce = u.searchParams.get("fail") === "1"
    if (failOnce && n.fetches[url] === 1) {
      n.failures++
      return new Response("unauthorized", { status: 401 })
    }
    const mime = u.pathname.endsWith(".webp") ? "image/webp" : "image/jpeg"
    const idx = Number(u.pathname.match(/page-(\d+)/)?.[1] ?? 0)
    const blob = await canvasBlob(mime, idx)
    return new Response(blob, { status: 200, headers: { "Content-Type": mime } })
  }
}

api.setCredentials("user", "pass", "dXNlcjpwYXNz")

function TmpWebpRemoteWrapper({ kind, pageCount }: { kind: string; pageCount: number }) {
  const ext = kind.includes("webp") ? "webp" : "jpg"
  const fail = kind.includes("fail") ? "?fail=1" : ""
  const paths = Array.from(
    { length: pageCount },
    (_, i) => `https://fake.test/page-${i + 1}.${ext}${fail}`,
  )
  const rootStore = createImageRootStore(kind, paths)
  return (
    <ScreenContainer
      rootStore={rootStore}
      stackScreen={{ name: "Viewer", story: () => <ViewerScreen /> }}
    />
  )
}

async function measureRemoteAndReport(canvasElement: HTMLElement, kind: string) {
  const w = (canvasElement.ownerDocument.defaultView ?? window) as any
  const n = w.__shakeNet ?? { fetches: {}, failures: 0, imgLoads: 0, srcSwaps: 0 }
  try {
    await measureAndReport(canvasElement, kind)
  } catch (e) {
    const report = JSON.parse((e as Error).message)
    report.diag = {
      mockFlag: !!w.__shakeFetchMock,
      sameWindow: w === window,
      href: w.location?.href,
    }
    report.net = {
      fetchCount: Object.values(n.fetches).reduce((a: number, b: number) => a + b, 0),
      distinctUrls: Object.keys(n.fetches).length,
      failures: n.failures,
      imgLoads: n.imgLoads,
      srcSwaps: n.srcSwaps,
      perUrl: n.fetches,
    }
    throw new Error(JSON.stringify(report))
  }
}

export const RemoteWebp: Story = {
  render: (args) => <TmpWebpRemoteWrapper {...(args as any)} />,
  args: { kind: "remote-webp", pageCount: 8 },
  play: async ({ canvasElement }) => {
    await measureRemoteAndReport(canvasElement as HTMLElement, "remote-webp")
  },
}

export const RemoteJpeg: Story = {
  render: (args) => <TmpWebpRemoteWrapper {...(args as any)} />,
  args: { kind: "remote-jpeg", pageCount: 8 },
  play: async ({ canvasElement }) => {
    await measureRemoteAndReport(canvasElement as HTMLElement, "remote-jpeg")
  },
}

export const RemoteWebpFail: Story = {
  render: (args) => <TmpWebpRemoteWrapper {...(args as any)} />,
  args: { kind: "remote-webp-fail", pageCount: 8 },
  play: async ({ canvasElement }) => {
    await measureRemoteAndReport(canvasElement as HTMLElement, "remote-webp-fail")
  },
}