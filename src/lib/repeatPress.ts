/**
 * Pure UI timer controller for hold-to-repeat stepper buttons.
 */
export interface RepeatPressController {
  start: (onTick: () => void) => void;
  stop: () => void;
  consumeLongPress: () => boolean;
}

export function createRepeatPressController(
  delayMs = 400,
  intervalMs = 100,
): RepeatPressController {
  let timerId: number | null = null;
  let intervalId: number | null = null;
  let didLongPress = false;

  const stop = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  };

  const start = (onTick: () => void) => {
    stop();
    didLongPress = false;
    timerId = window.setTimeout(() => {
      didLongPress = true;
      onTick();
      intervalId = window.setInterval(onTick, intervalMs);
    }, delayMs);
  };

  const consumeLongPress = () => {
    if (!didLongPress) return false;
    didLongPress = false;
    return true;
  };

  return { start, stop, consumeLongPress };
}
