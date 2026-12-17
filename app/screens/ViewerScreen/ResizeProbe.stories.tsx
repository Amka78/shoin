import { RootStoreModel } from "@/models"
import { ViewerScreen } from "@/screens/ViewerScreen/ViewerScreen"
import type { Meta, StoryObj } from "@storybook/react"
import { useMemo } from "react"
import { ScreenContainer } from "../../../.storybook/stories/screens/ScreenContainer"
import { createMockImagePage } from "../../components/BookViewer/bookViewerStoryData"

// 一時的な調査用ストーリー（リサイズでページが変わるか計測する）。確認後に削除する。

const PAGE_COUNT = 12

function createImagePaths(count: number): string[] {
  return Array.from({ length: count }, (_, i) => createMockImagePage(i, count))
}

function createProbeRootStore(
  readingStyle: "singlePage" | "facingPageWithTitle" | "verticalScroll",
) {
  const format = "EPUB"
  return RootStoreModel.create({
    authenticationStore: { token: "dXNlcjpwYXNz", userId: "user", password: "pass" },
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
                formats: [format],
                lastModified: null,
                seriesIndex: null,
                size: 123456,
                sort: null,
                tags: [],
                timestamp: null,
                title: "Probe Book",
                uuid: "sample-uuid-probe",
                selectedFormat: format,
                rating: null,
                languages: ["en"],
                langNames: { en: "English" },
                formatSizes: { [format]: 123456 },
                cover: undefined,
              },
              path: createImagePaths(PAGE_COUNT),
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
          clientSetting: [
            {
              id: 1,
              verticalReadingStyle: readingStyle,
              verticalPageDirection: "right",
              horizontalReadingStyle: readingStyle,
              horizontalPageDirection: "right",
            },
          ],
          bookDisplayFields: [],
          fieldMetadataList: {},
          selectedBook: 1,
          virtualLibraries: [],
        },
      },
      selectedLibrary: "library-1",
      readingHistories: [
        { libraryId: "library-1", bookId: 1, format, currentPage: 0, cachedPath: [] },
      ],
    },
  })
}

function ResizeProbeWrapper({
  readingStyle,
}: {
  readingStyle: "singlePage" | "facingPageWithTitle" | "verticalScroll"
}) {
  const rootStore = useMemo(() => createProbeRootStore(readingStyle), [readingStyle])

  return (
    <ScreenContainer
      rootStore={rootStore}
      stackScreen={{ name: "Viewer", story: () => <ViewerScreen /> }}
    />
  )
}

export default {
  title: "Screens/ViewerScreen/ResizeProbe",
  component: ResizeProbeWrapper,
  args: { readingStyle: "singlePage" },
  argTypes: {
    readingStyle: {
      control: "select",
      options: ["singlePage", "facingPageWithTitle", "verticalScroll"],
    },
  },
} as Meta<typeof ResizeProbeWrapper>

type Story = StoryObj<typeof ResizeProbeWrapper>

export const SinglePage: Story = { args: { readingStyle: "singlePage" } }
export const FacingPageWithTitle: Story = { args: { readingStyle: "facingPageWithTitle" } }
export const VerticalScroll: Story = { args: { readingStyle: "verticalScroll" } }
