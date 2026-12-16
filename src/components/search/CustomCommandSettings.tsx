import { validSelect } from '~lib/secure-read'
import React, { useState } from 'react'
import type { CustomCommand } from '~types'
import { isKeyUnique, validateCommandKey, mergeCommands } from '~lib/command-parser'
import { t } from '~lib/i18n'
interface Props {
  customCommands: Record<string, CustomCommand>
  onCustomCommandsChange: (commands: Record<string, CustomCommand>) => void
}
interface CommandFormState {
  key: string
  description: string
  soql: string
  useToolingApi: boolean
  nameField: string
  descriptionFields: string
}

export function CustomCommandSettings({ customCommands, onCustomCommandsChange }: Props) {
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [isAddingNew, setIsAddingNew] = useState(false)
  const [formState, setFormState] = useState<CommandFormState>({
    key: '',
    description: '',
    soql: '',
    useToolingApi: false,
    nameField: 'Name',
    descriptionFields: ''
  })
  const [formError, setFormError] = useState<string | null>(null)

  const allCommands = mergeCommands(customCommands)

  const handleEditCommand = (cmd: CustomCommand) => {
    setEditingKey(cmd.key)
    setIsAddingNew(false)
    setFormState({
      key: cmd.key,
      description: cmd.description,
      soql: cmd.soql,
      useToolingApi: cmd.useToolingApi,
      nameField: cmd.nameField || 'Name',
      descriptionFields: cmd.descriptionFields?.join(', ') || ''
    })
    setFormError(null)
  }

  const handleSaveCommand = () => {
    const keyValidation = validateCommandKey(formState.key)
    if (!keyValidation.valid) {
      setFormError(t(keyValidation.error || 'Invalid command'))
      return
    }

    if (!isKeyUnique(formState.key, allCommands, editingKey || undefined)) {
      setFormError(t('This command is already in use'))
      return
    }

    if (!formState.description.trim()) {
      setFormError(t('Description is required'))
      return
    }

    if (!formState.soql.trim()) {
      setFormError(t('SOQL query is required'))
      return
    }

    if (!formState.soql.toLowerCase().includes('{query}')) {
      setFormError(t('SOQL must contain {query} placeholder'))
      return
    }

    if (!validSelect(formState.soql, true)) {
      setFormError(t('Use a read-only SELECT with quoted placeholders.'))
      return
    }
    if (!formState.nameField.trim()) {
      setFormError(t('Name field is required'))
      return
    }

    const newCommands = { ...customCommands }

    if (editingKey && editingKey !== formState.key.toLowerCase()) {
      delete newCommands[editingKey]
    }

    const key = formState.key.toLowerCase()
    const descFields = formState.descriptionFields
      .split(',')
      .map((f) => f.trim())
      .filter((f) => f)
    newCommands[key] = {
      key,
      description: formState.description,
      soql: formState.soql,
      useToolingApi: formState.useToolingApi,
      isBuiltin: false,
      nameField: formState.nameField.trim(),
      descriptionFields: descFields.length > 0 ? descFields : undefined
    }

    onCustomCommandsChange(newCommands)
    resetForm()
  }

  const handleDeleteCommand = (key: string) => {
    if (!confirm(t('Delete command ":{key}"?', { key }))) {
      return
    }
    const newCommands = { ...customCommands }
    delete newCommands[key]
    onCustomCommandsChange(newCommands)
  }

  const resetForm = () => {
    setEditingKey(null)
    setIsAddingNew(false)
    setFormState({
      key: '',
      description: '',
      soql: '',
      useToolingApi: false,
      nameField: 'Name',
      descriptionFields: ''
    })
    setFormError(null)
  }

  const handleExportCommands = () => {
    if (Object.keys(customCommands).length === 0) {
      return
    }
    // Export without isBuiltin and key properties (key is the object key)
    const exportData: Record<string, Omit<CustomCommand, 'isBuiltin' | 'key'>> = {}
    for (const [cmdKey, cmd] of Object.entries(customCommands)) {
      exportData[cmdKey] = {
        description: cmd.description,
        soql: cmd.soql,
        useToolingApi: cmd.useToolingApi,
        nameField: cmd.nameField,
        ...(cmd.descriptionFields && cmd.descriptionFields.length > 0
          ? { descriptionFields: cmd.descriptionFields }
          : {})
      }
    }
    const dataStr = JSON.stringify(exportData, null, 2)
    const blob = new Blob([dataStr], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ultraforce-commands-${new Date().toISOString().split('T')[0]}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const handleImportCommands = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json'
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      try {
        if (file.size > 256000) throw new Error('FILE_SIZE')
        const text = await file.text()
        const imported = JSON.parse(text) as Record<string, Partial<CustomCommand>>
        // Validate structure (key comes from object key, not cmd.key)
        const validCommands: Record<string, CustomCommand> = {}
        for (const [key, cmd] of Object.entries(imported)) {
          if (
            validateCommandKey(key).valid &&
            !Object.hasOwn(Object.prototype, key) &&
            !Object.hasOwn(allCommands, key) &&
            cmd &&
            typeof cmd === 'object' &&
            validSelect(cmd.soql, true) &&
            /\{query\}/i.test(cmd.soql) &&
            typeof cmd.nameField === 'string' &&
            /^[a-z]\w*(?:\.[a-z]\w*)*$/i.test(cmd.nameField) &&
            (cmd.description === undefined || typeof cmd.description === 'string') &&
            (cmd.useToolingApi === undefined || typeof cmd.useToolingApi === 'boolean') &&
            (cmd.descriptionFields === undefined ||
              (Array.isArray(cmd.descriptionFields) &&
                cmd.descriptionFields.every((f) => typeof f === 'string' && /^[\w.]+$/.test(f))))
          ) {
            validCommands[key] = {
              key,
              description: cmd.description || '',
              soql: cmd.soql,
              useToolingApi: cmd.useToolingApi || false,
              isBuiltin: false,
              nameField: cmd.nameField,
              descriptionFields: cmd.descriptionFields
            }
          }
        }
        if (Object.keys(validCommands).length === 0) {
          alert(t('No valid commands found in file'))
          return
        }
        const merged = { ...customCommands, ...validCommands }
        onCustomCommandsChange(merged)
        alert(t('Imported {count} command(s)', { count: Object.keys(validCommands).length }))
      } catch {
        alert(t('Failed to parse file. Please ensure it is a valid JSON file.'))
      }
    }
    input.click()
  }

  const startAddNew = () => {
    setIsAddingNew(true)
    setEditingKey(null)
    setFormState({
      key: '',
      description: '',
      soql: "SELECT Id, Name FROM MyObject__c WHERE Name LIKE '%{query}%' ORDER BY Name LIMIT 50",
      useToolingApi: false,
      nameField: 'Name',
      descriptionFields: ''
    })
    setFormError(null)
  }

  const renderCommandForm = () => (
    <div className="command-edit-form">
      <div className="command-form-row">
        <label className="command-form-label">{t('Command')}</label>
        <input
          type="text"
          value={formState.key}
          onChange={(e) => setFormState({ ...formState, key: e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '') })}
          placeholder={t('e.g. log')}
          className="command-input"
          maxLength={10}
        />
      </div>
      <div className="command-form-row">
        <label className="command-form-label">{t('Description')}</label>
        <input
          type="text"
          value={formState.description}
          onChange={(e) => setFormState({ ...formState, description: e.target.value })}
          placeholder={t('e.g. My Logs')}
          className="command-input"
        />
      </div>
      <div className="command-form-row">
        <label className="command-form-label">{t('SOQL Query')}</label>
        <textarea
          value={formState.soql}
          onChange={(e) => setFormState({ ...formState, soql: e.target.value })}
          placeholder="SELECT Id, Name FROM ... WHERE Name LIKE '%{query}%'"
          className="command-textarea"
          rows={3}
        />
        <span className="command-form-hint">
          {t('Use')} {'{query}'} {t('as search placeholder')}
        </span>
      </div>
      <div className="command-form-row-inline">
        <div className="command-form-row">
          <label className="command-form-label">{t('Name Field')}</label>
          <input
            type="text"
            value={formState.nameField}
            onChange={(e) => setFormState({ ...formState, nameField: e.target.value })}
            placeholder="Name"
            className="command-input"
          />
        </div>
        <div className="command-form-row">
          <label className="command-form-label">{t('Description Fields')}</label>
          <input
            type="text"
            value={formState.descriptionFields}
            onChange={(e) => setFormState({ ...formState, descriptionFields: e.target.value })}
            placeholder="Field1, Field2"
            className="command-input"
          />
        </div>
      </div>
      <span className="command-form-hint">
        {t('Supports relationship fields (e.g., Owner.Name). Multiple fields separated by comma.')}
      </span>
      <div className="command-form-row">
        <label className="command-toggle-option">
          <input
            type="checkbox"
            checked={formState.useToolingApi}
            onChange={(e) => setFormState({ ...formState, useToolingApi: e.target.checked })}
          />
          <span>{t('Use Tooling API')}</span>
        </label>
      </div>
      {formError && <div className="command-form-error">{formError}</div>}
      <div className="command-edit-actions">
        <button className="cmd-btn cmd-btn-save" onClick={handleSaveCommand}>
          {t('Save')}
        </button>
        <button className="cmd-btn cmd-btn-cancel" onClick={resetForm}>
          {t('Cancel')}
        </button>
      </div>
    </div>
  )

  return (
    <div className="setting-section">
      <h3 className="section-title">{t('Custom Commands')}</h3>
      <p className="section-desc">{t('Create your own commands with custom SOQL queries.')}</p>
      <div className="commands-list">
        {Object.values(customCommands).map((cmd) => (
          <div key={cmd.key} className="command-row">
            {editingKey === cmd.key ? (
              renderCommandForm()
            ) : (
              <>
                <span className="command-key">:{cmd.key}</span>
                <div className="command-info">
                  <span className="command-desc">{cmd.description}</span>
                  <span className="command-api-tag">{cmd.useToolingApi ? 'Tooling' : 'REST'}</span>
                </div>
                <div className="command-actions">
                  <button className="cmd-icon-btn" onClick={() => handleEditCommand(cmd)} title={t('Edit')}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                  </button>
                  <button
                    className="cmd-icon-btn cmd-icon-btn-danger"
                    onClick={() => handleDeleteCommand(cmd.key)}
                    title={t('Delete')}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                  </button>
                </div>
              </>
            )}
          </div>
        ))}

        {isAddingNew && <div className="command-row">{renderCommandForm()}</div>}

        {Object.keys(customCommands).length === 0 && !isAddingNew && (
          <div className="commands-empty">{t('No custom commands yet')}</div>
        )}
      </div>
      {!isAddingNew && !editingKey && (
        <div className="commands-footer">
          <button className="cmd-btn cmd-btn-add" onClick={startAddNew}>
            {t('+ Add Command')}
          </button>
          <div className="commands-footer-right">
            <button
              className="cmd-btn cmd-btn-secondary"
              onClick={handleImportCommands}
              title={t('Import commands from JSON file')}
            >
              {t('Import')}
            </button>
            <button
              className="cmd-btn cmd-btn-secondary"
              onClick={handleExportCommands}
              disabled={Object.keys(customCommands).length === 0}
              title={t('Export commands to JSON file')}
            >
              {t('Export')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
