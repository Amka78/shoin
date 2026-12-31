import { BookDetailModal } from "@/components/Modals/BookDetailModal"
import { BookDetailModalContent } from "@/components/Modals/BookDetailModal"
import { BOOK_DETAIL_WINDOW_SIZE } from "@/components/Modals/bookDetailWindowSize"
import { useConvergence } from "@/hooks/useConvergence"
import type { ApppNavigationProp } from "@/navigators/types"
import { BookDetailScreen } from "@/screens/BookDetailScreen/BookDetailScreen"
import { useNavigation } from "@react-navigation/native"
import type { Meta, StoryObj } from "@storybook/react"
import { findByTestId, waitFor } from "@testing-library/react"
import { type ReactElement, useLayoutEffect } from "react"
import { View } from "react-native"
import { action } from "storybook/actions"
import { expect } from "storybook/test"

import { defaultBookImageUrl } from "../../../.storybook/stories/defaultBookImageUrl"
import { ScreenContainer } from "../../../.storybook/stories/screens/ScreenContainer"
import { createBookScreenRootStore } from "../../../.storybook/stories/screens/bookScreenStoryData"

async function clickByTestId(canvasElement: HTMLElement, testId: string) {
  const button = canvasElement.querySelector(`[data-testid="${testId}"]`)
  if (!button || typeof (button as { click?: unknown }).click !== "function") {
    throw new Error(`Element with data-testid='${testId}' was not found.`)
  }
  ;(button as unknown as { click: () => void }).click()
}

async function playBookDetailOpenAction({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  await clickByTestId(canvasElement, "book-detail-open-button")
}

async function playBookDetailDownloadAction({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  await clickByTestId(canvasElement, "book-detail-download-button")
}

async function playBookDetailConvertNavigation({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  await clickByTestId(canvasElement, "book-detail-convert-button")
}

async function playBookDetailEditNavigation({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  await clickByTestId(canvasElement, "book-detail-edit-button")
}

async function playBookDetailOcrNavigation({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  await clickByTestId(canvasElement, "book-detail-ocr-button")
}

async function playBookDetailDeleteAction({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  await clickByTestId(canvasElement, "book-detail-delete-button")
}

// デスクトップ（横幅の広い表示）では、詳細は表示項目（表紙＋メニュー＋項目）に
// 合わせた幅に縮め、画面いっぱいの大きなダイアログにはしない。
async function playDesktopModalFitsContent({ canvasElement }: { canvasElement: HTMLElement }) {
  const content = (await findByTestId(canvasElement, "book-detail-modal-content")) as HTMLElement

  const width = await waitFor(() => {
    const measured = content.getBoundingClientRect().width
    if (measured <= 0) throw new Error("book detail modal content has no width yet")
    return measured
  })

  await expect(width).toBeGreaterThan(600)
  await expect(width).toBeLessThan(window.innerWidth * 0.95)
}

const BookDetailWindowContent = BookDetailModalContent as unknown as (props: {
  modal: unknown
  imageUrl: string
  openBook: () => void
  closeDetail: () => void
  presentation?: "window"
}) => ReactElement

function BookDetailWindowSizeStory({ imageUrl }: { imageUrl: string }) {
  const modalProp = createBookDetailModalProps(imageUrl)
  return (
    <View
      style={{
        height: BOOK_DETAIL_WINDOW_SIZE.height,
        width: BOOK_DETAIL_WINDOW_SIZE.width,
      }}
    >
      <BookDetailWindowContent
        modal={modalProp}
        imageUrl={imageUrl}
        openBook={() => {}}
        closeDetail={() => {}}
        presentation="window"
      />
    </View>
  )
}

// Electrobun の子ウィンドウと同じサイズの箱に詳細を並べ、表示項目が収まることを確認する
async function playEmbeddedWindowFitsContent({ canvasElement }: { canvasElement: HTMLElement }) {
  const root = (await findByTestId(canvasElement, "modal-root-embedded")) as HTMLElement
  const fields = (await findByTestId(canvasElement, "book-detail-fields")) as HTMLElement

  await waitFor(() => {
    if (root.getBoundingClientRect().width <= 0) throw new Error("no layout yet")
  })

  const rootRect = root.getBoundingClientRect()
  const fieldsRect = fields.getBoundingClientRect()

  await expect(Math.round(rootRect.width)).toBe(BOOK_DETAIL_WINDOW_SIZE.width)
  // 右端・下端が子ウィンドウからはみ出さない
  await expect(fieldsRect.right).toBeLessThanOrEqual(rootRect.right + 1)
  await expect(fieldsRect.bottom).toBeLessThanOrEqual(rootRect.bottom + 1)
}

const defaultImageUrl = defaultBookImageUrl

const BookDetailModalStoryComponent = BookDetailModal as unknown as (props: {
  modal: unknown
}) => ReactElement

function createBookDetailModalProps(imageUrl: string) {
  return {
    params: {
      imageUrl,
      onLinkPress: () => {},
    },
    closeAllModals: () => {},
    closeModal: () => {},
    openModal: () => {},
  }
}

function ResponsiveBookDetailStory({ imageUrl }: { imageUrl: string }) {
  const { isLarge } = useConvergence()
  const navigation = useNavigation<ApppNavigationProp>()
  const modalProp = createBookDetailModalProps(imageUrl)

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: !isLarge,
    })
  }, [isLarge, navigation])

  return isLarge ? <BookDetailModalStoryComponent modal={modalProp} /> : <BookDetailScreen />
}

export default {
  component: BookDetailScreen,
  title: "Screens/BookDetailScreen",
  args: {
    onOpenBookAction: action("action:bookDetail.open"),
    onDownloadBookAction: action("action:bookDetail.download"),
    onNavigateToBookConvert: action("navigate:BookConvert"),
    onNavigateToBookEdit: action("navigate:BookEdit"),
    onNavigateToBookOcr: action("navigate:BookOcrReview"),
    onDeleteBookAction: action("action:bookDetail.delete"),
  },
  argTypes: {
    onOpenBookAction: { action: "action:bookDetail.open" },
    onDownloadBookAction: { action: "action:bookDetail.download" },
    onNavigateToBookConvert: { action: "navigate:BookConvert" },
    onNavigateToBookEdit: { action: "navigate:BookEdit" },
    onNavigateToBookOcr: { action: "navigate:BookOcrReview" },
    onDeleteBookAction: { action: "action:bookDetail.delete" },
  },
  decorators: [
    (_Story, context) => {
      const args = context.args as {
        imageUrl?: string
        forceModal?: boolean
        forceWindow?: boolean
        onOpenBookAction?: () => void | Promise<void>
        onDownloadBookAction?: () => void | Promise<void>
        onNavigateToBookConvert?: (params: { imageUrl: string }) => void
        onNavigateToBookEdit?: (params: { imageUrl: string }) => void
        onNavigateToBookOcr?: (params: { imageUrl: string }) => void
        onDeleteBookAction?: () => void | Promise<void>
      }
      const imageUrl = args.imageUrl ?? defaultImageUrl
      const onOpenBookAction = args.onOpenBookAction ?? action("action:bookDetail.open")
      const onDownloadBookAction = args.onDownloadBookAction ?? action("action:bookDetail.download")
      const onNavigateToBookConvert = args.onNavigateToBookConvert ?? action("navigate:BookConvert")
      const onNavigateToBookEdit = args.onNavigateToBookEdit ?? action("navigate:BookEdit")
      const onNavigateToBookOcr = args.onNavigateToBookOcr ?? action("navigate:BookOcrReview")
      const onDeleteBookAction = args.onDeleteBookAction ?? action("action:bookDetail.delete")

      return (
        <ScreenContainer
          rootStore={createBookScreenRootStore()}
          stackScreen={{
            name: "BookDetail",
            initialParams: {
              imageUrl,
              onLinkPress: () => {},
              onOpenBookAction,
              onDownloadBookAction,
              onNavigateToBookConvert,
              onNavigateToBookEdit,
              onNavigateToBookOcr,
              onDeleteBookAction,
            },
            options: {
              headerShown: true,
            },
            story: () =>
              args.forceWindow ? (
                <BookDetailWindowSizeStory imageUrl={imageUrl} />
              ) : args.forceModal ? (
                <BookDetailModalStoryComponent modal={createBookDetailModalProps(imageUrl)} />
              ) : (
                <ResponsiveBookDetailStory imageUrl={imageUrl} />
              ),
          }}
        />
      )
    },
  ],
} as Meta<typeof BookDetailScreen>
type Story = StoryObj<typeof BookDetailScreen>

export const SmallMobile: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
}

export const ConvertNavigatesOnSmallScreen: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
  play: playBookDetailConvertNavigation,
}

export const OpenRunsActionOnSmallScreen: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
  play: playBookDetailOpenAction,
}

export const DownloadRunsActionOnSmallScreen: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
  play: playBookDetailDownloadAction,
}

export const EditRunsActionOnSmallScreen: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
  play: playBookDetailEditNavigation,
}

export const DeleteRunsActionOnSmallScreen: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
  play: playBookDetailDeleteAction,
}

export const OcrRunsActionOnSmallScreen: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
  play: playBookDetailOcrNavigation,
}

export const LargeMobile: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile2",
    },
  },
}

export const Tablet: Story = {
  parameters: {
    viewport: {
      defaultViewport: "tablet",
    },
  },
}

// デスクトップ相当の幅で詳細モーダルを直接出す（play で内容サイズに収まることを検証する）
export const ContentSizedModal: Story = {
  args: {
    forceModal: true,
  },
  parameters: {
    viewport: {
      defaultViewport: "tablet",
    },
  },
  play: playDesktopModalFitsContent,
}

// Electrobun の子ウィンドウ（内容サイズ）で詳細がはみ出さないことを検証する
export const EmbeddedWindow: Story = {
  args: {
    forceWindow: true,
  },
  play: playEmbeddedWindowFitsContent,
}
