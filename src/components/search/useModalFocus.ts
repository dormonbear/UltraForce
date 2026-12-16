import { useRef, useState, useEffect, type KeyboardEvent } from 'react'
import { useSearchStore } from '~stores/search-store'

const MAX_FOCUS_RECLAIMS = 5
export function useModalFocus(isVisible: boolean, showSettings: boolean) {
  const inputRef = useRef<HTMLInputElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)
  // Capture focus before autofocus runs. / 在自动聚焦前记录原焦点。
  const [previouslyFocused] = useState<Element | null>(() => document.activeElement)

  useEffect(() => {
    return () => {
      const previous = previouslyFocused as HTMLElement | null
      if (previous && typeof previous.focus === 'function') {
        previous.focus()
      }
    }
  }, [previouslyFocused])

  useEffect(() => {
    if (isVisible) {
      if (showSettings && modalRef.current) {
        const firstSetting = modalRef.current.querySelector<HTMLElement>('.settings-jumps button')
        ;(firstSetting ?? modalRef.current).focus()
      } else if (inputRef.current) {
        inputRef.current.focus()
        inputRef.current.select()
      }
    }
  }, [isVisible, showSettings])

  // Reclaim focus from the host page a limited number of times. / 限制从宿主页面收回焦点的次数。
  useEffect(() => {
    const input = inputRef.current
    if (!isVisible || showSettings || !input) return
    let reclaims = 0
    let pending: number | undefined
    const handleFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null
      if (next && modalRef.current?.contains(next)) return
      if (reclaims++ >= MAX_FOCUS_RECLAIMS) return
      if (pending !== undefined) cancelAnimationFrame(pending)
      pending = requestAnimationFrame(() => {
        pending = undefined
        const active = (input.getRootNode() as Document | ShadowRoot).activeElement
        if (active && modalRef.current?.contains(active)) return
        if (input.isConnected && useSearchStore.getState().isVisible) {
          input.focus()
        }
      })
    }
    input.addEventListener('focusout', handleFocusOut)
    return () => {
      input.removeEventListener('focusout', handleFocusOut)
      if (pending !== undefined) cancelAnimationFrame(pending)
    }
  }, [isVisible, showSettings])

  // Browser controls require a click to restore focus. / 浏览器控件占用焦点时需点击恢复。
  const [pageHasFocus, setPageHasFocus] = useState(() => document.hasFocus())
  useEffect(() => {
    const handleWindowFocus = () => setPageHasFocus(true)
    window.addEventListener('focus', handleWindowFocus)
    return () => window.removeEventListener('focus', handleWindowFocus)
  }, [])

  const trapFocus = (event: KeyboardEvent, forward: boolean) => {
    const modal = modalRef.current
    if (!modal) return
    const focusables = Array.from(
      modal.querySelectorAll<HTMLElement>(
        '[data-section]:focus, button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => !el.hidden && el.getAttribute('aria-hidden') !== 'true' && !el.closest('[inert]'))
    if (focusables.length === 0) return
    const focused = event.target === modal ? (modal.getRootNode() as Document | ShadowRoot).activeElement : event.target
    const currentIndex = focusables.indexOf(focused as HTMLElement)
    const next = forward
      ? (focusables[currentIndex + 1] ?? focusables[0])
      : (focusables[currentIndex - 1] ?? focusables[focusables.length - 1])
    event.preventDefault()
    event.stopPropagation()
    next.focus()
  }

  return { inputRef, modalRef, pageHasFocus, trapFocus }
}
