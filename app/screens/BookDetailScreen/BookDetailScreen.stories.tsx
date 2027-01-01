import { BookDetailModal } from "@/components/Modals/BookDetailModal"
import { useConvergence } from "@/hooks/useConvergence"
import type { ApppNavigationProp } from "@/navigators/types"
import { BookDetailScreen } from "@/screens/BookDetailScreen/BookDetailScreen"
import { useNavigation } from "@react-navigation/native"
import type { Meta, StoryObj } from "@storybook/react"
import { findByTestId, waitFor } from "@testing-library/react"
import { type ReactElement, useLayoutEffect } from "react"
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
    onDeleteBookAction: action("action:bookDetail.delete"),
  },
  argTypes: {
    onOpenBookAction: { action: "action:bookDetail.open" },
    onDownloadBookAction: { action: "action:bookDetail.download" },
    onNavigateToBookConvert: { action: "navigate:BookConvert" },
    onNavigateToBookEdit: { action: "navigate:BookEdit" },
    onDeleteBookAction: { action: "action:bookDetail.delete" },
  },
  decorators: [
    (_Story, context) => {
      const args = context.args as {
        imageUrl?: string
        forceModal?: boolean
        onOpenBookAction?: () => void | Promise<void>
        onDownloadBookAction?: () => void | Promise<void>
        onNavigateToBookConvert?: (params: { imageUrl: string }) => void
        onNavigateToBookEdit?: (params: { imageUrl: string }) => void
        onDeleteBookAction?: () => void | Promise<void>
      }
      const imageUrl = args.imageUrl ?? defaultImageUrl
      const onOpenBookAction = args.onOpenBookAction ?? action("action:bookDetail.open")
      const onDownloadBookAction = args.onDownloadBookAction ?? action("action:bookDetail.download")
      const onNavigateToBookConvert = args.onNavigateToBookConvert ?? action("navigate:BookConvert")
      const onNavigateToBookEdit = args.onNavigateToBookEdit ?? action("navigate:BookEdit")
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
              onDeleteBookAction,
            },
            options: {
              headerShown: true,
            },
            story: () =>
              args.forceModal ? (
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
