import type { TtsStatus, VoiceStatus } from './tts';

export type TtsAction = 'speak' | 'pause' | 'resume';

/** The one button that changes its label: Слушать / Пауза / Продолжить. */
export function primaryControl(status: TtsStatus): { label: string; action: TtsAction } | null {
  switch (status) {
    case 'unsupported':
      return null;
    case 'speaking':
      return { label: 'Пауза', action: 'pause' };
    case 'paused':
    case 'interrupted':
      return { label: 'Продолжить', action: 'resume' };
    default:
      return { label: 'Слушать', action: 'speak' };
  }
}

const INSTALL_HINT =
  'Настройки → Система → Язык и ввод → Синтез речи Google → установить языковой пакет «Русский». ' +
  'Затем полностью закройте Chrome и откройте снова. На iPhone: Настройки → Универсальный доступ → Устный контент → Голоса → Русский.';

export function voiceNotice(voice: VoiceStatus): string | null {
  switch (voice) {
    case 'unsupported':
      return 'Озвучка в этом браузере недоступна';
    case 'none':
      return `Голос не найден. ${INSTALL_HINT}`;
    case 'no-ru':
      return `Русского голоса нет, будет использован голос по умолчанию. ${INSTALL_HINT}`;
    default:
      return null;
  }
}

const VOICE_FAILURES = new Set(['ended-too-early', 'language-unavailable', 'synthesis-failed', 'synthesis-unavailable']);

export function errorNotice(status: TtsStatus, error: string | undefined): string | null {
  if (status !== 'interrupted') return null;
  if (error !== undefined && VOICE_FAILURES.has(error)) {
    return `Чтение прервалось: русский голос не отвечает. ${INSTALL_HINT} Затем нажмите «Продолжить».`;
  }
  const base = 'Чтение прервалось. Нажмите «Продолжить».';
  return error === 'network'
    ? `${base} Если голос сетевой, проверьте, что телефон не в авиарежиме, и что в синтезе речи Google установлен русский пакет.`
    : base;
}
