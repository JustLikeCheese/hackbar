<template>
  <VContainer fluid>
    <div class="pb-3">
      <VTextarea
        v-if="isUrlMerged"
        ref="urlInput"
        v-model="request.url"
        v-disable-prevent-default.keydown
        v-vscode-editing
        auto-grow
        class="monospaced"
        hide-details
        label="URL"
        :rows="1"
        variant="underlined"
        @focus="onFocus"
        @keydown="onKeydown"
      />
      <VTextarea
        v-if="!isUrlMerged"
        ref="urlInput"
        v-model="baseUrl"
        v-disable-prevent-default.keydown
        v-vscode-editing
        auto-grow
        class="monospaced"
        hide-details
        label="Base URL"
        :rows="1"
        variant="underlined"
        @beforeinput="onBaseUrlBeforeInput"
        @focus="onFocus"
        @keydown="onKeydown"
      />
      <VTextarea
        v-if="!isUrlMerged"
        ref="queryInput"
        v-model="queryString"
        v-disable-prevent-default.keydown
        v-vscode-editing
        auto-grow
        class="pt-2 monospaced"
        hide-details
        label="Params"
        :rows="1"
        variant="underlined"
        @focus="onFocus"
        @keydown="onKeydown"
      />
      <div class="d-flex flex-wrap ga-2 pt-3">
        <VBtn
          :prepend-icon="mdiSend"
          size="small"
          variant="tonal"
          @click="emit('execute')"
        >
          Send
          <VTooltip activator="parent" location="top">
            Execute the request (Enter)
          </VTooltip>
        </VBtn>
        <VBtn
          :prepend-icon="mdiLinkVariant"
          size="small"
          variant="tonal"
          @click="decodeUrl"
        >
          Decode
          <VTooltip activator="parent" location="top">
            URL-decode Base URL and Params
          </VTooltip>
        </VBtn>
        <VBtn
          :prepend-icon="copyIcon"
          size="small"
          variant="tonal"
          @click="copyUrl"
        >
          {{ copyLabel }}
          <VTooltip activator="parent" location="top">
            Copy the full URL
          </VTooltip>
        </VBtn>
        <VBtn
          :prepend-icon="toggleIcon(isUrlMerged)"
          size="small"
          variant="tonal"
          @click="isUrlMerged = !isUrlMerged"
        >
          Merge
          <VTooltip activator="parent" location="top">
            Edit the URL in one field
          </VTooltip>
        </VBtn>
        <VBtn
          :prepend-icon="toggleIcon(wordWrap)"
          size="small"
          variant="tonal"
          @click="wordWrap = !wordWrap"
        >
          Wrap
          <VTooltip activator="parent" location="top">
            Word wrap (Alt + Z)
          </VTooltip>
        </VBtn>
        <VBtn
          :prepend-icon="toggleIcon(isBodyEnabled)"
          size="small"
          variant="tonal"
          @click="isBodyEnabled = !isBodyEnabled"
        >
          POST
          <VTooltip activator="parent" location="top">
            Send as POST with a body
          </VTooltip>
        </VBtn>
      </div>
    </div>
    <VRow>
      <VCol v-show="isBodyEnabled" cols="12" md="6">
        <VSelect
          v-model="request.body.enctype"
          density="compact"
          :items="supportedEnctype"
          label="enctype"
          variant="underlined"
          hide-details
        />
        <VTextarea
          v-model="request.body.content"
          v-disable-prevent-default.keydown
          v-vscode-editing
          class="monospaced pt-3"
          label="Body"
          :rows="1"
          variant="underlined"
          auto-grow
          hide-details
          @focus="onFocus"
          @keydown="onKeydown"
        />
      </VCol>
      <VCol cols="12" md="6">
        <div style="padding: 11px 0 1px">
          <VBtn :elevation="2" @click="addHeader"> Modify Header </VBtn>
        </div>
        <div
          v-for="(header, index) in request.headers"
          :key="header._createdAt"
          class="d-flex align-baseline"
          :class="
            index === 0
              ? 'pt-3'
              : request.headers[index - 1].value.length === 0
                ? 'pt-3'
                : 'pt-2'
          "
        >
          <div>
            <VCheckboxBtn v-model="header.enabled" hide-details />
          </div>
          <div class="d-flex flex-column flex-fill">
            <div class="d-flex align-end">
              <VCombobox
                v-model="header.name"
                v-disable-prevent-default.keydown
                :items="commonRequestHeaders"
                class="monospaced"
                label="Name"
                :menu-props="{ maxHeight: 200 }"
                style="flex: 1 0"
                variant="underlined"
                hide-details
                @focus="onFocus"
              />
              <VTextField
                v-model="header.value"
                v-disable-prevent-default.keydown
                v-vscode-editing
                class="pl-2 monospaced"
                style="flex: 1 0"
                label="Value"
                variant="underlined"
                hide-details
                @focus="onFocus"
                @keydown="onKeydown"
              />
              <VBtn
                :icon="mdiClose"
                size="small"
                variant="text"
                @click="deleteHeader(index)"
              />
            </div>
            <div class="pt-1">
              <VChip
                v-if="!header.value.length"
                :prepend-icon="mdiSync"
                size="small"
                style="user-select: none"
                @click="header.removeIfEmptyValue = !header.removeIfEmptyValue"
              >
                Action:
                {{
                  header.removeIfEmptyValue
                    ? 'Remove header'
                    : 'Send empty value'
                }}
              </VChip>
            </div>
          </div>
        </div>
      </VCol>
    </VRow>
  </VContainer>
</template>

<script lang="ts">
import {
  mdiAlertCircleOutline,
  mdiCheck,
  mdiCheckboxBlankOutline,
  mdiCheckboxMarked,
  mdiClose,
  mdiContentCopy,
  mdiLinkVariant,
  mdiSend,
  mdiSync,
} from '@mdi/js'
import { PropType, computed, defineComponent, reactive, ref, watch } from 'vue'
import { VTextarea } from 'vuetify/components'
import { setWordWrap, wordWrapEnabled } from '../plugins/vscode-editing'
import bodyProcessors from '../processors'
import { copyText } from '../utils/clipboard'
import { BodyAvailableMethods, CommonRequestHeaders } from '../utils/constants'
import { safeUrlDecode } from '../utils/url-decode'

export default defineComponent({
  name: 'RequestPanelBasic',
  props: {
    modelValue: {
      type: Object as PropType<BrowseRequest>,
      required: true,
    },
  },
  emits: ['update:modelValue', 'focus', 'execute'],
  setup(props, { emit }) {
    const request = reactive(props.modelValue)
    watch(
      request,
      value => {
        emit('update:modelValue', value)
      },
      { deep: true },
    )

    /* Constants */
    const supportedEnctype = bodyProcessors.getNames()

    /* DOM element and refs */
    const urlInput = ref<InstanceType<typeof VTextarea>>()
    const queryInput = ref<InstanceType<typeof VTextarea>>()

    /* One URL field, or Base URL + Params (remembered) */
    const URL_MERGED_KEY = 'hackbar.urlMerged'
    const isUrlMerged = ref(false)
    try {
      isUrlMerged.value = localStorage.getItem(URL_MERGED_KEY) === 'on'
    } catch {
      // Storage unavailable: start with separate fields
    }
    watch(isUrlMerged, value => {
      try {
        localStorage.setItem(URL_MERGED_KEY, value ? 'on' : 'off')
      } catch {
        // The choice then lasts for this panel only
      }
    })

    const wordWrap = computed({
      get: () => wordWrapEnabled.value,
      set: setWordWrap,
    })

    /* URL = Base URL + Params */
    const splitUrl = (url: string) => {
      const index = url.search(/[?#]/)
      const base = (index < 0 ? url : url.slice(0, index)).replace(/\n+$/, '')
      const rest = index < 0 ? '' : url.slice(index)
      return { base, query: rest[0] === '?' ? rest.slice(1) : rest }
    }

    const joinUrl = (base: string, query: string) => {
      if (!query.length) {
        return base
      }
      return base + (query[0] === '#' ? '' : '?') + query
    }

    const baseUrl = computed({
      get: () => splitUrl(request.url).base,
      set: value => {
        const { base, query } = splitUrl(value)
        // A full URL (e.g. pasted) replaces both fields, while a stray "?"
        // or "#" keeps the current params
        request.url = query.replace(/^#/, '').length
          ? value
          : joinUrl(base, splitUrl(request.url).query)
      },
    })

    const queryString = computed({
      get: () => splitUrl(request.url).query,
      set: value => {
        request.url = joinUrl(
          splitUrl(request.url).base,
          value.replace(/^\?/, ''),
        )
      },
    })

    /* Computed */
    const isBodyEnabled = computed({
      get: () => {
        return BodyAvailableMethods.includes(request.method)
      },
      set: value => {
        request.method = value ? 'POST' : 'GET'
      },
    })

    /* Headers */
    const addHeader = () => {
      request.headers.unshift({
        enabled: true,
        name: '',
        value: '',
        removeIfEmptyValue: true,
        _createdAt: Date.now(),
      })
    }

    const deleteHeader = (index: number) => {
      request.headers.splice(index, 1)
    }

    /* Events */
    const onFocus = (event: FocusEvent) => {
      emit('focus', event)
    }

    // Enter executes the request; Shift + Enter inserts a newline.
    const onKeydown = (event: KeyboardEvent) => {
      if (
        event.key !== 'Enter' ||
        event.shiftKey ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.isComposing ||
        event.keyCode === 229
      ) {
        return
      }

      // v-disable-prevent-default replaces event.preventDefault with a no-op,
      // so call the original to stop the newline from being inserted.
      Event.prototype.preventDefault.call(event)
      emit('execute')
    }

    /* Decode URL */
    const getTextarea = (input: typeof urlInput) =>
      input.value!.$el.getElementsByTagName(
        'textarea',
      )[0] as HTMLTextAreaElement

    // Replace through execCommand so that Ctrl + Z undoes it
    const replaceText = (field: HTMLTextAreaElement, text: string) => {
      if (field.value === text) {
        return
      }
      field.focus()
      field.setSelectionRange(0, field.value.length)
      if (text.length) {
        document.execCommand('insertText', false, text)
      } else {
        document.execCommand('delete')
      }
    }

    const decodeUrl = () => {
      // "/" and "?" in the path keep their encoding: decoded they would
      // change the path or start the query string
      if (isUrlMerged.value) {
        const url = request.url
        const index = url.search(/[?#]/)
        const head = index < 0 ? url : url.slice(0, index)
        const rest = index < 0 ? '' : url.slice(index)
        replaceText(
          getTextarea(urlInput),
          safeUrlDecode(head, '/?') + safeUrlDecode(rest),
        )
        return
      }

      const base = safeUrlDecode(baseUrl.value, '/?')
      const query = safeUrlDecode(queryString.value)
      replaceText(getTextarea(urlInput), base)
      replaceText(getTextarea(queryInput), query)
    }

    /* Toggle buttons show their state as a checkbox */
    const toggleIcon = (enabled: boolean) =>
      enabled ? mdiCheckboxMarked : mdiCheckboxBlankOutline

    /* Copy URL */
    const copyState = ref<'idle' | 'copied' | 'failed'>('idle')
    let copyStateTimer: number | undefined

    const copyUrl = async () => {
      try {
        // Line breaks (e.g. from Split) are not part of the URL that is sent
        await copyText(request.url.replace(/[\r\n\t]/g, ''))
        copyState.value = 'copied'
      } catch {
        copyState.value = 'failed'
      }
      clearTimeout(copyStateTimer)
      copyStateTimer = window.setTimeout(() => {
        copyState.value = 'idle'
      }, 1500)
    }

    const copyIcon = computed(
      () =>
        ({
          idle: mdiContentCopy,
          copied: mdiCheck,
          failed: mdiAlertCircleOutline,
        })[copyState.value],
    )
    const copyLabel = computed(
      () =>
        ({ idle: 'Copy', copied: 'Copied', failed: 'Failed' })[copyState.value],
    )

    // A typed "?" starts the query string: continue in the Params field
    const onBaseUrlBeforeInput = (event: InputEvent) => {
      if (event.inputType !== 'insertText' || event.data !== '?') {
        return
      }

      Event.prototype.preventDefault.call(event)
      const params = queryInput.value!.$el.getElementsByTagName('textarea')[0]
      params.focus()
      params.setSelectionRange(0, 0)
    }

    /* Misc */
    const focus = () => {
      urlInput.value!.$el.getElementsByTagName('textarea')[0].focus()
    }

    return {
      mdiClose,
      mdiLinkVariant,
      mdiSend,
      mdiSync,

      emit,

      supportedEnctype,
      commonRequestHeaders: CommonRequestHeaders,

      urlInput,
      queryInput,

      request,
      isUrlMerged,
      wordWrap,
      baseUrl,
      queryString,
      isBodyEnabled,

      addHeader,
      deleteHeader,

      onFocus,
      onKeydown,
      onBaseUrlBeforeInput,
      decodeUrl,
      copyUrl,
      copyIcon,
      copyLabel,
      toggleIcon,

      focus,
    }
  },
})
</script>
