import type { ApppNavigationProp } from "@/navigators/types"
import { BookEditScreen } from "@/screens/BookEditScreen/BookEditScreen"
import { useNavigation } from "@react-navigation/native"
import type { Meta, StoryObj } from "@storybook/react"
import { useLayoutEffect } from "react"

import { defaultBookImageUrl } from "../../../.storybook/stories/defaultBookImageUrl"
import { ScreenContainer } from "../../../.storybook/stories/screens/ScreenContainer"
import { createBookScreenRootStore } from "../../../.storybook/stories/screens/bookScreenStoryData"

async function findByTestId(canvasElement: HTMLElement, testId: string): Promise<HTMLElement> {
  for (let retry = 0; retry < 15; retry += 1) {
    const found = canvasElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null
    if (found) {
      return found
    }

    await new Promise((resolve) => setTimeout(resolve, 20))
  }

  throw new Error(`Element with data-testid='${testId}' was not found.`)
}

async function findButtonByText(
  canvasElement: HTMLElement,
  text: string,
): Promise<HTMLButtonElement> {
  for (let retry = 0; retry < 15; retry += 1) {
    const buttons = Array.from(canvasElement.querySelectorAll("button")) as HTMLButtonElement[]
    const found = buttons.find((button) => button.textContent?.includes(text))
    if (found) {
      return found
    }

    await new Promise((resolve) => setTimeout(resolve, 20))
  }

  throw new Error(`Button containing text '${text}' was not found.`)
}

async function playFieldsVisible({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  await findByTestId(canvasElement, "book-edit-screen-fields-container")
}

async function playNavRowVisible({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  await findByTestId(canvasElement, "book-edit-nav-title")
}

async function playSmallScreenHeaderSaveButton({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  await findButtonByText(canvasElement, "Save")
}

async function playLargeScreenShowsSaveButton({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  await findButtonByText(canvasElement, "Save")
}

const defaultImageUrl = defaultBookImageUrl

function ResponsiveBookEditStory() {
  const navigation = useNavigation<ApppNavigationProp>()

  useLayoutEffect(() => {
    navigation.setOptions({
      // ストーリーでは大画面でもスクリーン自体を検証するためヘッダーを表示したままにする。
      headerShown: true,
    })
  }, [navigation])

  return <BookEditScreen />
}

export default {
  component: BookEditScreen,
  argTypes: {
    onSubmitPress: { action: null },
  },
  decorators: [
    (_Story, context) => {
      const imageUrl = (context.args as { imageUrl?: string }).imageUrl ?? defaultImageUrl

      return (
        <ScreenContainer
          rootStore={createBookScreenRootStore()}
          stackScreen={{
            name: "BookEdit",
            initialParams: {
              imageUrl,
            },
            options: {
              headerShown: true,
            },
            story: () => <ResponsiveBookEditStory />,
          }}
        />
      )
    },
  ],
  title: "Screens/BookEditScreen",
} as Meta<typeof BookEditScreen>
type Story = StoryObj<typeof BookEditScreen>
export const Basic: Story = {
  play: async ({ canvasElement }) => {
    await playFieldsVisible({ canvasElement })
    // カバーはキーボード非依存で常時表示（旧キーボード時非表示ロジックは削除済み）
    await findByTestId(canvasElement, "book-edit-screen-cover-container")
  },
}

// 日付欄（raw な <input type="date">）の文字色がブラウザ既定の黒ではなく、
// 同じ画面の他の入力欄（InputField）と同じ色で描画されること。
export const DateFieldColor: Story = {
  play: async ({ canvasElement }) => {
    await playFieldsVisible({ canvasElement })
    const dateInput = canvasElement.querySelector<HTMLInputElement>('input[type="date"]')
    if (!dateInput) {
      throw new Error("BookEdit の日付入力が見つからない")
    }
    const textInput = Array.from(canvasElement.querySelectorAll("input")).find(
      (element) => element.type !== "date",
    )
    if (!textInput) {
      throw new Error("比較対象の入力欄が見つからない")
    }
    const dateColor = getComputedStyle(dateInput).color
    const textColor = getComputedStyle(textInput).color
    if (dateColor !== textColor) {
      throw new Error(`日付欄の文字色が他の入力欄と揃っていない: ${dateColor} != ${textColor}`)
    }
  },
}

export const NavRowsVisible: Story = {
  play: async ({ canvasElement }) => {
    await playNavRowVisible({ canvasElement })
  },
}

export const SmallMobile: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
  play: async ({ canvasElement }) => {
    await playFieldsVisible({ canvasElement })
  },
}

export const SmallMobileHeaderSave: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
  play: async ({ canvasElement }) => {
    await playSmallScreenHeaderSaveButton({ canvasElement })
  },
}

export const LargeScreen: Story = {
  play: async ({ canvasElement }) => {
    await playLargeScreenShowsSaveButton({ canvasElement })
  },
}
