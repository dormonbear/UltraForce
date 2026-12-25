import { useState, type RefObject, type KeyboardEvent } from 'react'
export function useResultTools(
  modalRef: RefObject<HTMLDivElement | null>,
  inputRef: RefObject<HTMLInputElement | null>
) {
  const [tool, setTool] = useState<'actions' | 'preview' | null>(null)
  const [arrowSelection, setArrowSelection] = useState(false)
  function closeTool() {
    setTool(null)
    inputRef.current?.focus()
  }
  function toolKey(event: KeyboardEvent, focused: EventTarget | null, selected: boolean) {
    const mod = event.ctrlKey || event.metaKey
    if (selected && mod && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      if (tool) closeTool()
      else setTool('actions')
      return true
    }
    if (selected && tool) {
      event.preventDefault()
      const buttons = Array.from(modalRef.current?.querySelectorAll<HTMLButtonElement>('.tool-list button') ?? [])
      const index = buttons.indexOf(focused as HTMLButtonElement)
      if (event.key === 'Escape' || (event.key === ' ' && tool === 'preview')) closeTool()
      else if (mod && event.key.toLowerCase() === 'c')
        buttons.find((btn) => btn.dataset.copy === (event.shiftKey ? 'url' : 'api'))?.click()
      else if (event.key === ' ') setTool('preview')
      else if (event.key === 'Tab' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const backwards = event.shiftKey || event.key === 'ArrowUp'
        buttons[backwards ? (index <= 0 ? buttons.length - 1 : index - 1) : (index + 1) % buttons.length]?.focus()
      } else if (event.key === 'Enter') buttons[Math.max(index, 0)]?.click()
      return true
    }
    if (selected && event.key === ' ' && arrowSelection) {
      event.preventDefault()
      setTool('preview')
      return true
    }
    return false
  }
  return { tool, setTool, arrowSelection, setArrowSelection, closeTool, toolKey }
}
