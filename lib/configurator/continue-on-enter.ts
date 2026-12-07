export type EnterKeyEvent = {
  key: string;
  keyCode: number;
  repeat: boolean;
  nativeEvent: { isComposing: boolean };
  preventDefault: () => void;
};

const IME_PROCESS_KEY_CODE = 229;

export function isImeEnter(e: EnterKeyEvent): boolean {
  return e.nativeEvent.isComposing || e.keyCode === IME_PROCESS_KEY_CODE;
}

export function enterContinues(e: EnterKeyEvent, continueEnabled: boolean): boolean {
  if (e.key !== "Enter" || isImeEnter(e)) return false;
  e.preventDefault();
  return continueEnabled && !e.repeat;
}
