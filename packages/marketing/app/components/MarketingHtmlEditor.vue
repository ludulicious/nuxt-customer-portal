<script setup lang="ts">
import type * as Monaco from 'monaco-editor'

const props = withDefaults(
  defineProps<{
    disabled?: boolean
    height?: string
  }>(),
  {
    disabled: false,
    height: '28rem'
  }
)

const model = defineModel<string>({ required: true })
const container = useTemplateRef<HTMLDivElement>('container')
const colorMode = useColorMode()

let monacoModule: typeof Monaco | null = null
let editor: Monaco.editor.IStandaloneCodeEditor | null = null
let mounting = false
let disposed = false
let applyingExternal = false

function insertText(snippet: string) {
  if (!editor || props.disabled) {
    model.value = model.value ? `${model.value}\n${snippet}` : snippet
    return
  }
  const selection = editor.getSelection()
  if (!selection) {
    const end = editor.getModel()?.getFullModelRange().getEndPosition()
    if (end) {
      editor.executeEdits('insert-placeholder', [
        {
          range: {
            startLineNumber: end.lineNumber,
            startColumn: end.column,
            endLineNumber: end.lineNumber,
            endColumn: end.column
          },
          text: snippet,
          forceMoveMarkers: true
        }
      ])
    }
    editor.focus()
    return
  }
  editor.executeEdits('insert-placeholder', [{ range: selection, text: snippet, forceMoveMarkers: true }])
  editor.focus()
}

defineExpose({ insertText })

async function mountEditor(el: HTMLDivElement) {
  if (editor || mounting || disposed) {
    return
  }
  mounting = true
  try {
    const [{ default: EditorWorker }, { default: HtmlWorker }, { default: CssWorker }, monaco] = await Promise.all([
      import('monaco-editor/editor/editor.worker.js?worker'),
      import('monaco-editor/language/html/html.worker.js?worker'),
      import('monaco-editor/language/css/css.worker.js?worker'),
      import('monaco-editor')
    ])
    if (disposed || !el.isConnected) {
      return
    }

    const globalScope = globalThis as unknown as {
      MonacoEnvironment?: { getWorker: (_workerId: string, label: string) => Worker }
    }
    if (!globalScope.MonacoEnvironment) {
      globalScope.MonacoEnvironment = {
        getWorker(_workerId: string, label: string) {
          if (label === 'html' || label === 'handlebars' || label === 'razor') {
            return new HtmlWorker()
          }
          if (label === 'css' || label === 'scss' || label === 'less') {
            return new CssWorker()
          }
          return new EditorWorker()
        }
      }
    }

    monacoModule = monaco
    editor = monaco.editor.create(el, {
      value: model.value,
      language: 'html',
      theme: colorMode.value === 'dark' ? 'vs-dark' : 'vs',
      readOnly: props.disabled,
      minimap: { enabled: false },
      wordWrap: 'on',
      automaticLayout: true,
      tabSize: 2,
      fontSize: 13,
      lineNumbersMinChars: 3,
      scrollBeyondLastLine: false,
      padding: { top: 12, bottom: 12 },
      renderLineHighlight: 'gutter',
      fixedOverflowWidgets: true
    })

    editor.onDidChangeModelContent(() => {
      if (applyingExternal || !editor) {
        return
      }
      const next = editor.getValue()
      if (next !== model.value) {
        model.value = next
      }
    })
  } finally {
    mounting = false
  }
}

watch(
  container,
  (el) => {
    if (el && import.meta.client) {
      void mountEditor(el)
    }
  },
  { immediate: true }
)

watch(model, (next) => {
  if (!editor || next === editor.getValue()) {
    return
  }
  applyingExternal = true
  editor.setValue(next)
  applyingExternal = false
})

watch(
  () => colorMode.value,
  (mode) => {
    if (monacoModule) {
      monacoModule.editor.setTheme(mode === 'dark' ? 'vs-dark' : 'vs')
    }
  }
)

watch(
  () => props.disabled,
  (disabled) => {
    editor?.updateOptions({ readOnly: disabled })
  }
)

onBeforeUnmount(() => {
  disposed = true
  editor?.dispose()
  editor = null
})
</script>

<template>
  <ClientOnly>
    <div
      ref="container"
      class="w-full overflow-hidden rounded-md border border-default bg-default"
      :style="{ height }"
    />
    <template #fallback>
      <UTextarea
        v-model="model"
        :disabled="disabled"
        :rows="18"
        spellcheck="false"
        autocapitalize="off"
        wrap="off"
        class="w-full"
        :ui="{ base: 'font-mono text-xs leading-relaxed' }"
      />
    </template>
  </ClientOnly>
</template>
