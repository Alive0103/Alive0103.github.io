import type { Ref } from 'vue'
import { useAddonTwikoo, useTwikoo } from 'valaxy-addon-twikoo/client/index.ts'
import { computed, onUnmounted, ref } from 'vue'

export interface GuestbookMessage {
  id: string
  nick: string
  text: string
}

export function useGuestbookComments(root: Ref<HTMLElement | null>, onSubmitted: () => void) {
  const addon = useAddonTwikoo()
  const messages = ref<GuestbookMessage[]>([])
  const loaded = ref(false)
  let submittedInput: HTMLTextAreaElement | null = null
  let disposed = false

  function onCommentLoaded() {
    if (disposed)
      return

    const comments = root.value!.querySelectorAll<HTMLElement>('.tk-comments-container > .tk-comment')
    messages.value = Array.from(comments)
      .filter(comment => !comment.querySelector(':scope > .tk-main > .tk-row .tk-tag-yellow'))
      .map((comment) => {
        const content = comment.querySelector('.tk-content')!.cloneNode(true) as HTMLElement
        content.querySelectorAll('img').forEach(image => image.replaceWith(image.alt))
        content.querySelectorAll('br').forEach(br => br.replaceWith(' '))
        return {
          id: comment.id,
          nick: comment.querySelector('.tk-nick')!.textContent!.trim(),
          text: content.textContent!.replace(/\s+/g, ' ').trim(),
        }
      })
      .filter(message => message.text)
    loaded.value = true

    // 提交后等输入框清空、列表刷新，再显示发送反馈。
    if (submittedInput?.value === '') {
      submittedInput = null
      onSubmitted()
    }
  }

  useTwikoo(computed(() => ({
    ...addon.value.options!,
    el: '#world-comments',
    path: '/world/',
    placeholder: '最近有什么想分享的？\n一句问候，也很好。',
    onCommentLoaded,
    onSubmit(payload: { rid?: string }) {
      if (!payload.rid)
        submittedInput = root.value!.querySelector<HTMLTextAreaElement>('.tk-comments > .tk-submit textarea')!
    },
  })), '2.0.9')

  onUnmounted(() => {
    disposed = true
  })

  return { messages, loaded }
}
