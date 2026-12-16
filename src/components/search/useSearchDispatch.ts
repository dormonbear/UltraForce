import { useRef, useEffect } from 'react'
import { isCustomCommand } from '~types'
import type { ParsedCommand } from '~lib/command-parser'
export interface SearchCallbacks {
  onSearchPending?: () => void
  onCancelSearch?: () => void
  onSearch: (query: string, selectedTypes: string[], useFuzzy: boolean, hideManagedPkg: boolean) => void
  onCustomSearch?: (
    soqlTemplate: string,
    query: string,
    useToolingApi: boolean,
    nameField: string,
    descriptionFields?: string[]
  ) => void
  onSetupSearch?: (query: string) => void
}
interface DispatchOptions extends SearchCallbacks {
  isVisible: boolean
  closing: boolean
  pickerOpen: boolean
  showSettings: boolean
  query: string
  parsedCommand: ParsedCommand
  selectedTypes: string[]
  hasSession: boolean
  fuzzySearch: boolean
  hideManagedPackage: boolean
  maxResultsPerType: number
  settingsReady: boolean
  scopeReady: boolean
  clearResults: () => void
}
export function useSearchDispatch({
  isVisible,
  closing,
  pickerOpen,
  showSettings,
  query,
  parsedCommand,
  selectedTypes,
  hasSession,
  fuzzySearch,
  hideManagedPackage,
  maxResultsPerType,
  settingsReady,
  scopeReady,
  onSearchPending,
  onCancelSearch,
  clearResults,
  onSearch,
  onCustomSearch,
  onSetupSearch
}: DispatchOptions) {
  // Keep callbacks current without restarting timers. / 更新回调时不重启计时器。
  const onSearchRef = useRef(onSearch)
  useEffect(() => {
    onSearchRef.current = onSearch
  }, [onSearch])

  // Clear results when entering a new command. / 切换指令时清空结果。
  const prevCommandKeyRef = useRef<string | null>(null)
  useEffect(() => {
    const currentKey = parsedCommand.isCommand ? parsedCommand.commandKey : null
    if (currentKey !== prevCommandKeyRef.current) {
      prevCommandKeyRef.current = currentKey
      if (currentKey !== null) {
        clearResults()
      }
    }
  }, [parsedCommand.isCommand, parsedCommand.commandKey, clearResults])

  const onCustomSearchRef = useRef(onCustomSearch)
  useEffect(() => {
    onCustomSearchRef.current = onCustomSearch
  }, [onCustomSearch])

  const onSetupSearchRef = useRef(onSetupSearch)
  useEffect(() => {
    onSetupSearchRef.current = onSetupSearch
  }, [onSetupSearch])

  const lastInputTime = useRef<number | null>(null)
  useEffect(() => {
    if (!isVisible || closing || pickerOpen || showSettings) return
    const searchQuery = parsedCommand.isCommand ? parsedCommand.query : query
    const command = parsedCommand.isCommand ? parsedCommand.command : null
    if (command?.key === 'g') {
      onSearchPending?.()
      onSetupSearchRef.current?.(searchQuery)
      return onCancelSearch
    }
    if (!searchQuery.trim() || !hasSession) {
      lastInputTime.current = null
      return
    }

    const custom = command && isCustomCommand(command) ? command : null
    const types = parsedCommand.types || selectedTypes
    if (!custom && (!settingsReady || !scopeReady || !types.length)) return

    // Respond sooner after a pause and batch rapid keystrokes. / 停顿后尽快响应，连续输入时合并查询。
    const now = performance.now()
    const rapid = lastInputTime.current !== null && now - lastInputTime.current < 150
    const live = custom || types.some((type) => ['User', 'Queue', 'Group'].includes(type))
    const delay = live ? (rapid ? 300 : 180) : rapid ? 140 : 65
    lastInputTime.current = now
    onSearchPending?.()
    const timer = setTimeout(() => {
      if (custom) {
        onCustomSearchRef.current?.(
          custom.soql,
          searchQuery,
          custom.useToolingApi,
          custom.nameField,
          custom.descriptionFields
        )
      } else {
        onSearchRef.current(searchQuery, types, fuzzySearch, hideManagedPackage)
      }
    }, delay)
    return () => {
      clearTimeout(timer)
      onCancelSearch?.()
    }
  }, [
    isVisible,
    closing,
    pickerOpen,
    showSettings,
    query,
    parsedCommand,
    selectedTypes,
    hasSession,
    fuzzySearch,
    hideManagedPackage,
    maxResultsPerType,
    settingsReady,
    scopeReady,
    onSearchPending,
    onCancelSearch
  ])
}
