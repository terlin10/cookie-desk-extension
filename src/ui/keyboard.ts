/** Enter 送出；輸入法選字中的 Enter 不算。 */
export function submitOnEnter(submit: () => void) {
  return (e: KeyboardEvent) => {
    if (e.isComposing) return
    e.preventDefault()
    submit()
  }
}
