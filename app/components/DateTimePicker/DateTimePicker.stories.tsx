import type { Meta, StoryObj } from "@storybook/react"
import React from "react"
import { expect } from "storybook/test"
import { withComponentHolder } from "../../../.storybook/stories/ComponentHolder"
import { DateTimePicker } from "./DateTimePicker"

export default {
  title: "DateTimePicker",
  component: DateTimePicker,
  args: {
    // native は parseISO、web は value.split("T")[0] を呼ぶため ISO 文字列が契約。
    value: "2024-06-15T00:00:00.000Z",
  },
  argTypes: {
    onChange: { action: "Change DateTime." },
  },
  decorators: [withComponentHolder],
} as Meta<typeof DateTimePicker>

type CheckboxStory = StoryObj<typeof DateTimePicker>

function getDateInput(canvasElement: HTMLElement): HTMLInputElement {
  const input = canvasElement.querySelector<HTMLInputElement>("input[type='date']")
  if (!input) throw new Error("date input not found")
  return input
}

export const Basic: CheckboxStory = {
  play: async ({ canvasElement }) => {
    const input = getDateInput(canvasElement)
    await expect(input.value).toBe("2024-06-15")

    // raw な <input> は gluestack のスタイルを継承せず、以前はブラウザ既定の黒のまま
    // だった。テーマのトークン色（$textLight900 / $textDark50）になっていることを確認する。
    const color = getComputedStyle(input).color
    await expect(["rgb(38, 38, 38)", "rgb(245, 245, 245)"]).toContain(color)
  },
}

export const Compact: CheckboxStory = {
  args: { size: "sm" },
  play: async ({ canvasElement }) => {
    const input = getDateInput(canvasElement)
    // テーブルのセル向けの sm レイアウトでは文字を小さくする
    await expect(getComputedStyle(input).fontSize).toBe("14px")
  },
}
