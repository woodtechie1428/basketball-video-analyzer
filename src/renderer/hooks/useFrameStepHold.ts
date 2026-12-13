import { useEffect, useMemo, useRef, type RefObject } from "react";
import { createFrameStepHold } from "../utils/frameStepHold";

export const isPlaybackInput = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches("input, textarea, select"));

export function useFrameStepHold(
  videoRef: RefObject<HTMLVideoElement>,
  stepFrame: (offset: number, lastFrameTime?: number) => boolean,
) {
  const step = useRef(stepFrame);
  step.current = stepFrame;
  const hold = useMemo(() => createFrameStepHold(
    () => videoRef.current,
    (offset, lastFrameTime) => step.current(offset, lastFrameTime),
  ), [videoRef]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) hold.reset();
    };
    const onFocus = (event: FocusEvent) => {
      if (isPlaybackInput(event.target)) hold.stop();
    };
    window.addEventListener("keyup", hold.keyUp, true);
    window.addEventListener("blur", hold.reset);
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("focusin", onFocus);
    return () => {
      window.removeEventListener("keyup", hold.keyUp, true);
      window.removeEventListener("blur", hold.reset);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("focusin", onFocus);
      hold.reset();
    };
  }, [hold]);

  return hold;
}
