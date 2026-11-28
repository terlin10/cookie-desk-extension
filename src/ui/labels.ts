import type { Notice, UndoLabel } from '../core/workbench'
import { useI18n } from '../i18n'

/** 操作與通知的顯示文字，snackbar 與復原橫幅共用。 */
export function useOperationLabels() {
  const { t } = useI18n()

  const undoLabel = (label: UndoLabel) =>
    'count' in label ? t(`undo.${label.kind}`, { count: label.count }) : t(`undo.${label.kind}`, { name: label.name })

  const noticeText = (notice: Notice) => {
    switch (notice.kind) {
      case 'added':
        return t('notice.added', { name: notice.name })
      case 'saved':
        return t('notice.saved', { name: notice.name })
      case 'deleted':
        return t('notice.deleted', { name: notice.name })
      case 'deletedAll':
        return notice.failed
          ? t('notice.deletedAllPartial', { count: notice.deleted, failed: notice.failed })
          : t('notice.deletedAll', { count: notice.deleted })
      case 'replaced':
        return notice.failed
          ? t('notice.replacedPartial', { count: notice.replaced, failed: notice.failed })
          : t('notice.replaced', { count: notice.replaced })
      case 'undone':
        return t('notice.undone', { label: undoLabel(notice.label) })
      case 'undoFailed':
        return t('notice.undoFailed', { label: undoLabel(notice.label), failed: notice.failed, total: notice.total })
    }
  }

  return { undoLabel, noticeText }
}
