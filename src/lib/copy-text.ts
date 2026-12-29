import { toast } from 'sonner'

/**
 * Copy text and report the real outcome. The previous call sites
 * fired `navigator.clipboard.writeText` without awaiting it and
 * toasted success unconditionally — including when the Clipboard API
 * was unavailable (non-secure context) or permission was denied, so
 * users were told a link was copied when it was not.
 */
export async function copyText(text: string, successMessage = 'Link copied'): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
    await navigator.clipboard.writeText(text)
    toast.success(successMessage)
    return true
  } catch {
    toast.error('Could not copy automatically', {
      description: 'Select the link and copy it manually.',
    })
    return false
  }
}
