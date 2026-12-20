import { IconButton } from "@/components"
import type { Meta, StoryObj } from "@storybook/react"
import { getPalette } from "@/theme"
import { expect, waitFor, within } from "storybook/test"

import { ComponentHolder } from "../../../.storybook/stories/ComponentHolder"

export default {
  title: "IconButton",
  component: IconButton,
  args: {
    name: "access-point",
  },
  argTypes: {
    onPress: { action: "Press IconButton." },
  },
  parameters: {
    notes: "Pressable icon",
  },
  decorators: [
    (Story) => (
      <ComponentHolder>
        <Story />
      </ComponentHolder>
    ),
  ],
} as Meta<typeof IconButton>

type StoryProps = StoryObj<typeof IconButton>

export const Basic: StoryProps = {}
export const NoPressable: StoryProps = {
  pressable: false,
}

// #rrggbb / #rrggbbaa / rgba(...) をブラウザ computed style の文字列へ変換する。
function computedColor(color: string): string {
  if (!color.startsWith("#")) {
    return color
  }
  const hex = color.slice(1)
  const r = Number.parseInt(hex.slice(0, 2), 16)
  const g = Number.parseInt(hex.slice(2, 4), 16)
  const b = Number.parseInt(hex.slice(4, 6), 16)
  if (hex.length === 8) {
    const a = Math.round((Number.parseInt(hex.slice(6, 8), 16) / 255) * 100) / 100
    return `rgba(${r}, ${g}, ${b}, ${a})`
  }
  return `rgb(${r}, ${g}, ${b})`
}

// 実カーソル位置に依存せず、要素へ直接 pointer イベントを発行して hover 状態を切り替える。
// （ブラウザ初期カーソルがコンテナ左上のボタン上にあると、マウント直後に hover が
// 発火して非決定的になるため userEvent.hover は使わない）
function hover(el: Element) {
  el.dispatchEvent(new PointerEvent("pointerenter", { bubbles: true, pointerType: "mouse" }))
}
function unhover(el: Element) {
  el.dispatchEvent(new PointerEvent("pointerleave", { bubbles: true, pointerType: "mouse" }))
}
function pressDown(el: Element) {
  el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0, buttons: 1 }))
}
function pressUp(el: Element) {
  el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0, buttons: 0 }))
}

async function playInteractionStates({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  const canvas = within(canvasElement)
  // ボタン描画の完了を待つ
  await canvas.findByTestId("icon-button-interaction")
  const palette = getPalette(
    window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light",
  )

  // ホバー/押下の再レンダリングで DOM ノードが置き換えられるため、
  // 捕捉した参照のまま使わず、各アサーションで最新ノードを引き直す。
  const buttonHost = () => {
    const el = canvas.getByTestId("icon-button-interaction") as HTMLElement
    const iconEl = el.firstElementChild as HTMLElement | null
    if (!iconEl) {
      throw new Error("IconButton のアイコン要素が見つかりません")
    }
    return { button: el, icon: iconEl }
  }
  const assertBg = (expected: string) =>
    waitFor(() => {
      const actual = getComputedStyle(buttonHost().icon).backgroundColor
      expect(actual, `expected backgroundColor=${expected} but got ${actual}`).toBe(expected)
    })
  const assertColor = (expected: string) =>
    waitFor(() => expect(getComputedStyle(buttonHost().icon).color).toBe(expected))
  const assertBorder = (expected: string) =>
    waitFor(() => expect(getComputedStyle(buttonHost().icon).borderColor).toBe(expected))

  // 通常: アイコンは透明背景
  unhover(buttonHost().button)
  await assertBg("rgba(0, 0, 0, 0)")

  // ホバー: 朱の薄い背景
  hover(buttonHost().button)
  await assertBg(computedColor(palette.accentSoft))

  // クリック中: 朱の背景 + アイコン墨色
  pressDown(buttonHost().button)
  await assertBg(computedColor(palette.accent))
  await assertBorder(computedColor(palette.accent))
  await assertColor(computedColor(palette.accentInk))

  // 離すとホバー状態へ戻り、離脱で通常へ戻る
  pressUp(buttonHost().button)
  await assertBg(computedColor(palette.accentSoft))
  unhover(buttonHost().button)
  await assertBg("rgba(0, 0, 0, 0)")
}

export const InteractionStates: StoryProps = {
  render: () => <IconButton testID="icon-button-interaction" name="access-point" />,
  play: playInteractionStates,
}
