import { Button } from "@/components"
import type { Meta, StoryObj } from "@storybook/react"
import { getPalette } from "@/theme"
import React from "react"
import { expect, waitFor, within } from "storybook/test"

import { ComponentHolder } from "../../../.storybook/stories/ComponentHolder"

export default {
  title: "Button",
  component: Button,
  decorators: [
    (Story) => (
      <ComponentHolder>
        <Story />
      </ComponentHolder>
    ),
  ],
} as Meta<typeof Button>

type ButtonStory = StoryObj<typeof Button>

export const Basic: ButtonStory = {
  args: {
    tx: "connectScreen.connect",
  },
  argTypes: {
    onPress: { action: "pressed the button" },
  },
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

function currentPalette() {
  const dark = window.matchMedia?.("(prefers-color-scheme: dark)").matches
  return getPalette(dark ? "dark" : "light")
}

async function playOutlineInteractionStates({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  const canvas = within(canvasElement)
  // ボタン描画の完了を待つ
  await canvas.findByTestId("button-interaction-outline")
  const palette = currentPalette()

  // ホバー/押下の再レンダリングで DOM ノードが置き換えられるため、
  // 捕捉した参照のまま使わず、各アサーションで最新ノードを引き直す。
  const button = () => canvas.getByTestId("button-interaction-outline") as HTMLElement
  const assertBg = (expected: string) =>
    waitFor(() => expect(getComputedStyle(button()).backgroundColor).toBe(expected))
  const assertBorder = (expected: string) =>
    waitFor(() => expect(getComputedStyle(button()).borderColor).toBe(expected))

  unhover(button())
  await assertBg("rgba(0, 0, 0, 0)")

  hover(button())
  await assertBg(computedColor(palette.accentSoft))
  await assertBorder(computedColor(palette.accent))

  pressDown(button())
  await assertBg(computedColor(`${palette.accent}2e`))
  await assertBorder(computedColor(palette.accent))

  pressUp(button())
  await assertBg(computedColor(palette.accentSoft))

  unhover(button())
  await assertBg("rgba(0, 0, 0, 0)")
}

async function playSolidInteractionStates({
  canvasElement,
}: {
  canvasElement: HTMLElement
}) {
  const canvas = within(canvasElement)
  // ボタン描画の完了を待つ
  await canvas.findByTestId("button-interaction-solid")
  const palette = currentPalette()

  // ホバー/押下の再レンダリングで DOM ノードが置き換えられるため、
  // 捕捉した参照のまま使わず、各アサーションで最新ノードを引き直す。
  const button = () => canvas.getByTestId("button-interaction-solid") as HTMLElement
  const assertBg = (expected: string) =>
    waitFor(() => expect(getComputedStyle(button()).backgroundColor).toBe(expected))

  unhover(button())
  await assertBg(computedColor(palette.accent))

  hover(button())
  await assertBg(computedColor(palette.accentHover))

  pressDown(button())
  await assertBg(computedColor(palette.accentPressed))

  pressUp(button())
  unhover(button())
  await assertBg(computedColor(palette.accent))
}

export const InteractionStates: ButtonStory = {
  render: () => <Button testID="button-interaction-outline">OK</Button>,
  play: playOutlineInteractionStates,
}

export const InteractionStatesSolid: ButtonStory = {
  render: () => (
    <Button testID="button-interaction-solid" variant="solid">
      OK
    </Button>
  ),
  play: playSolidInteractionStates,
}
