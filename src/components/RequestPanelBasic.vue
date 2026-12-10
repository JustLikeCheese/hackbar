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
        <VBtn :prepend-icon="mdiSend" variant="tonal" @click="emit('execute')">
          Send
        </VBtn>
        <VBtn :prepend-icon="mdiLinkVariant" variant="text" @click="decodeUrl">
          Decode URL
        </VBtn>
        <VBtn :prepend-icon="copyIcon" variant="text" @click="copyUrl">
          {{ copyLabel }}
        </VBtn>
        <VSpacer />
        <div class="d-flex flex-wrap ga-4">
          <VSwitch
            v-model="isUrlMerged"
            class="flex-grow-0"
            :color="themeName === 'dark' ? 'white' : 'black'"
            density="compact"
            label="Merge URL"
            hide-details
          />
          <VSwitch
            v-model="wordWrap"
            class="flex-grow-0"
            :color="themeName === 'dark' ? 'white' : 'black'"
            density="compact"
            label="Word wrap"
            hide-details
          />
        </div>
      </div>
    </div>
    <VRow>
      <VCol cols="12" md="6">
        <div class="d-flex flex-wrap align-center">
          <VSwitch
            ref="postEnabledSwitch"
            v-model="isBodyEnabled"
            class="flex-grow-0"
            :color="themeName === 'dark' ? 'white' : 'black'"
            label="Use POST method"
            hide-details
          />
          <VSpacer />
          <VSelect
            v-show="isBodyEnabled"
            ref="enctypeSelect"
            v-model="request.body.enctype"
            :class="postControlWrapped ? 'pt-5' : ''"
            density="compact"
            :items="supportedEnctype"
            label="enctype"
            variant="underlined"
            hide-details
          />
        </div>
        <VTextarea
          v-show="isBodyEnabled"
          v-model="request.body.content"
          v-disable-prevent-default.keydown
          v-vscode-editing
          class="monospaced"
          :class="postControlWrapped ? 'pt-3' : 'pt-1'"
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
  mdiClose,
  mdiContentCopy,
  mdiLinkVariant,
  mdiSend,
  mdiSync,
} from '@mdi/js'
import { MaybeComputedElementRef, useElementBounding } from '@vueuse/core'
import { PropType, computed, defineComponent, reactive, ref, watch } from 'vue'
import { VSelect, VSwitch, VTextarea } from 'vuetify/components'
import { useTheme } from 'vuetify/framework'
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

    const theme = useTheme()

    /* Constants */
    const supportedEnctype = bodyProcessors.getNames()

    /* DOM element and refs */
    const urlInput = ref<InstanceType<typeof VTextarea>>()
    const queryInput = ref<InstanceType<typeof VTextarea>>()
    const postEnabledSwitch = ref<InstanceType<typeof VSwitch>>()
    const enctypeSelect = ref<InstanceType<typeof VSelect>>()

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

    /* RWD */
    const { y: enctypeSelectTop, height: enctypeSelectHeight } =
      useElementBounding(enctypeSelect as MaybeComputedElementRef)
    const { y: postEnabledSwitchTop, height: postEnabledSwitchHeight } =
      useElementBounding(postEnabledSwitch as MaybeComputedElementRef)
    const postControlWrapped = computed(() => {
      const selectCenter =
        enctypeSelectTop.value + enctypeSelectHeight.value / 2
      const switchCenter =
        postEnabledSwitchTop.value + postEnabledSwitchHeight.value / 2

      return Math.abs(selectCenter - switchCenter) > 0.0001
    })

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
        ({ idle: 'Copy URL', copied: 'Copied', failed: 'Copy failed' })[
          copyState.value
        ],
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
      postEnabledSwitch,
      enctypeSelect,

      request,
      isUrlMerged,
      wordWrap,
      baseUrl,
      queryString,
      isBodyEnabled,

      themeName: theme.global.name,
      postControlWrapped,

      addHeader,
      deleteHeader,

      onFocus,
      onKeydown,
      onBaseUrlBeforeInput,
      decodeUrl,
      copyUrl,
      copyIcon,
      copyLabel,

      focus,
    }
  },
})
</script>
