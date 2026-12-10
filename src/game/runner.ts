import type { Action, Save, Summary } from "../content/types"
import { apply } from "./logic"

export type RunnerHooks = {
  onToast?: (text: string) => void
  onFx?: (fx: "fadeGhost" | "hearts") => void
  onMoved?: () => void
  onSay: (speaker: string | undefined, text: string) => void
  onChoice: (prompt: string | undefined, options: { label: string; actions: Action[] }[]) => void
  onEnded: (summary: Summary) => void
}

/**
 * Drain queued script actions until a dialogue/choice pauses execution or the day ends.
 * Shared by the live game engine and automated tests so conditional branches never diverge.
 */
export function pumpQueue(save: Save, queue: Action[], hooks: RunnerHooks, maxSteps = 500): "paused" | "ended" | "done" {
  let guard = 0
  while (queue.length && guard++ < maxSteps) {
    const action = queue.shift()!
    const result = apply(save, action)
    for (const toast of result.toasts ?? []) hooks.onToast?.(toast)
    if (result.prepend?.length) queue.unshift(...result.prepend)
    if (result.fx) hooks.onFx?.(result.fx)
    if (result.moved) hooks.onMoved?.()
    if (result.say) {
      hooks.onSay(result.say.speaker, result.say.text)
      return "paused"
    }
    if (result.choice) {
      hooks.onChoice(result.choice.prompt, result.choice.options)
      return "paused"
    }
    if (result.ended) {
      hooks.onEnded(result.ended)
      return "ended"
    }
  }
  if (guard >= maxSteps) throw new Error("Script ran away")
  return "done"
}
