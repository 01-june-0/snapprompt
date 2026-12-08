import { useEffect, useState } from 'preact/hooks';
import { t } from '@shared/i18n';
import { dismissPickerShortcutNudge, getPickerShortcutNudgeDismissed, storageErrorKey, subscribe } from '@shared/store';
import { STORAGE_KEYS } from '@shared/types';
import './picker-shortcut-nudge.css';

export function PickerShortcutNudge({ commands, onError }: {
  commands: chrome.commands.Command[] | undefined;
  onError: (message: string) => void;
}) {
  const [dismissed, setDismissed] = useState<boolean>();

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void getPickerShortcutNudgeDismissed().then((value) => {
        if (active) setDismissed((previous) => previous === true || value);
      }).catch(() => {});
    };
    const unsubscribe = subscribe(refresh, STORAGE_KEYS.pickerShortcutNudgeDismissed);
    refresh();
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (dismissed !== false || commands?.find(({ name }) => name === 'open-picker')?.shortcut !== '') return null;

  async function dismiss() {
    try {
      await dismissPickerShortcutNudge();
      setDismissed(true);
    } catch (error) {
      onError(t(storageErrorKey(error)));
    }
  }

  return (
    <div class="picker-shortcut-nudge">
      <span>{t('shortcutNudge.unset')}</span>
      <button type="button" onClick={() => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}>
        {t('opt.shortcuts.open')}
      </button>
      <button type="button" class="picker-shortcut-nudge-dismiss" aria-label={t('shortcutNudge.dismiss')} onClick={dismiss}>×</button>
    </div>
  );
}
