import { TRANSPORT_KEYS } from "./keycaps.ts";

export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

// Match the main player's frame stepping, which assumes 30 fps.
const FRAME_DURATION = 1 / 30;

export const frameStepTarget = (time: number, offset: number, lastFrameTime?: number): number => {
  if (lastFrameTime !== undefined) {
    // Seek just inside the adjacent frame to allow for timestamp rounding.
    const target = lastFrameTime + offset + 0.001;
    if (Math.sign(target - time) === Math.sign(offset)) return target;
  }
  return time + offset;
};

export interface VideoSkip {
  key: Exclude<keyof typeof TRANSPORT_KEYS, "play">;
  text: string;
  title: string;
  seconds: number;
  frame?: boolean;
}

export const SKIPS_BACK: VideoSkip[] = [
  { key: "back1m", text: "−1m", title: "app.video.skip1minBack", seconds: -60 },
  { key: "back30s", text: "−30s", title: "app.video.skip30sBack", seconds: -30 },
  { key: "back5s", text: "−5s", title: "app.video.skip5sBack", seconds: -5 },
  { key: "backFrame", text: "−1f", title: "app.video.previousFrame", seconds: -FRAME_DURATION, frame: true },
];

export const SKIPS_FORWARD: VideoSkip[] = [
  { key: "fwdFrame", text: "+1f", title: "app.video.nextFrame", seconds: FRAME_DURATION, frame: true },
  { key: "fwd5s", text: "+5s", title: "app.video.skip5sForward", seconds: 5 },
  { key: "fwd30s", text: "+30s", title: "app.video.skip30sForward", seconds: 30 },
  { key: "fwd1m", text: "+1m", title: "app.video.skip1minForward", seconds: 60 },
];

export function skipForKey({
  key, ctrlKey, metaKey, altKey, shiftKey,
}: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): VideoSkip | undefined {
  const skips = key === "ArrowLeft" ? SKIPS_BACK : key === "ArrowRight" ? SKIPS_FORWARD : undefined;
  const modifier = ctrlKey || metaKey ? "mod" : altKey ? "alt" : shiftKey ? "shift" : undefined;
  return skips?.find(skip => TRANSPORT_KEYS[skip.key].mods[0] === modifier);
}
