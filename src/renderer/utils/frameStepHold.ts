const HOLD_DELAY_MS = 220;
const REPEAT_INTERVAL_MS = 85;
const SEEK_POLL_MS = 16;
const FRAME_WAIT_MS = 180;

type FrameVideo = Pick<HTMLVideoElement, "seeking"> & Partial<Pick<
  HTMLVideoElement, "requestVideoFrameCallback" | "cancelVideoFrameCallback"
>>;

interface Hold {
  key: string;
  video: FrameVideo;
  timer?: ReturnType<typeof setTimeout>;
  frame?: number;
}

/** One immediate step, followed by paced steps while the same chord is held. */
export function createFrameStepHold(
  getVideo: () => FrameVideo | null,
  stepFrame: (offset: number, lastFrameTime?: number) => boolean,
) {
  const pressedArrows = new Set<string>();
  let active: Hold | undefined;

  const cancelFrame = (hold: Hold) => {
    if (hold.frame !== undefined) hold.video.cancelVideoFrameCallback?.(hold.frame);
    hold.frame = undefined;
  };

  const stop = () => {
    if (!active) return;
    clearTimeout(active.timer);
    cancelFrame(active);
    active = undefined;
  };

  const keyDown = ({ key, repeat }: Pick<KeyboardEvent, "key" | "repeat">, offset?: number): boolean => {
    if (key !== "ArrowLeft" && key !== "ArrowRight") return false;
    // After Shift is released, the OS can still send unmodified arrow repeats.
    // Consume those until the arrow is released, so they can't seek five seconds.
    if (pressedArrows.has(key)) return true;
    if (offset === undefined) return false;
    if (repeat) return true;

    pressedArrows.add(key);
    stop();
    const video = getVideo();
    if (!video) return true;
    const hold: Hold = { key, video };
    active = hold;

    const step = (delay: number, lastFrameTime?: number) => {
      let presentedTime: number | undefined;
      hold.frame = video.requestVideoFrameCallback?.((_, metadata) => {
        presentedTime = metadata.mediaTime;
        hold.frame = undefined;
      });
      if (!stepFrame(offset, lastFrameTime)) {
        stop();
        return;
      }
      let paintDeadline: number | undefined;
      const next = () => {
        if (active !== hold) return;
        if (getVideo() !== video) {
          stop();
          return;
        }
        // Never interrupt decoding a seek. A same-frame seek may not paint a
        // new frame, so a missing paint alone only delays the next step briefly.
        if (!video.seeking) paintDeadline ??= Date.now() + FRAME_WAIT_MS;
        if (video.seeking || (hold.frame !== undefined && Date.now() < (paintDeadline ?? Infinity))) {
          hold.timer = setTimeout(next, SEEK_POLL_MS);
          return;
        }
        cancelFrame(hold);
        step(REPEAT_INTERVAL_MS, presentedTime === lastFrameTime ? undefined : presentedTime);
      };
      hold.timer = setTimeout(next, delay);
    };

    step(HOLD_DELAY_MS);
    return true;
  };

  const keyUp = ({ key }: Pick<KeyboardEvent, "key">) => {
    pressedArrows.delete(key);
    if (key === "Shift" || active?.key === key) stop();
  };

  const reset = () => {
    stop();
    pressedArrows.clear();
  };

  return { keyDown, keyUp, stop, reset };
}
