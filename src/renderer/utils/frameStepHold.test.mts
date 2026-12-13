import assert from "node:assert/strict";
import { test } from "node:test";
import { createFrameStepHold } from "./frameStepHold.ts";

function fixture() {
  const steps: number[] = [];
  const frameTimes: (number | undefined)[] = [];
  const frames = new Map<number, VideoFrameRequestCallback>();
  let frameId = 0;
  let atBoundary = false;
  const video = {
    seeking: false,
    requestVideoFrameCallback(callback: VideoFrameRequestCallback) {
      frames.set(++frameId, callback);
      return frameId;
    },
    cancelVideoFrameCallback(id: number) {
      frames.delete(id);
    },
  };
  const repeat = createFrameStepHold(() => video, (offset, lastFrameTime) => {
    if (atBoundary) return false;
    steps.push(offset);
    frameTimes.push(lastFrameTime);
    video.seeking = true;
    return true;
  });
  const paint = (mediaTime = 1) => {
    for (const [id, callback] of frames) {
      frames.delete(id);
      callback(0, { mediaTime, expectedDisplayTime: 0, presentationTime: 0, presentedFrames: 1, width: 320, height: 180 });
    }
  };
  const seeked = () => { video.seeking = false; };
  const finishStep = () => {
    seeked();
    paint();
  };
  const setBoundary = () => { atBoundary = true; };
  return { repeat, steps, frameTimes, frames, seeked, paint, finishStep, setBoundary };
}

const right = { key: "ArrowRight", repeat: false };
const left = { key: "ArrowLeft", repeat: false };
const frame = 1 / 30;

test("a tap steps immediately and releases all scheduled work", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { repeat, steps, frames } = fixture();
  assert.equal(repeat.keyDown(right, frame), true);
  assert.deepEqual(steps, [frame]);
  repeat.keyUp(right);
  t.mock.timers.tick(1000);
  assert.deepEqual(steps, [frame]);
  assert.equal(frames.size, 0);
});

test("holding either direction repeats without OS key repeats and stops on arrow release", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  for (const [arrow, offset] of [[right, frame], [left, -frame]] as const) {
    const { repeat, steps, finishStep } = fixture();
    repeat.keyDown(arrow, offset);
    finishStep();
    t.mock.timers.tick(300);
    finishStep();
    t.mock.timers.tick(100);
    assert.deepEqual(steps, [offset, offset, offset]);
    repeat.keyUp(arrow);
    t.mock.timers.tick(500);
    assert.equal(steps.length, 3);
  }
});

test("waits for the previous seek and its frame before repeating", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { repeat, steps, frameTimes, seeked, paint } = fixture();
  repeat.keyDown(right, frame);
  t.mock.timers.tick(500);
  assert.deepEqual(steps, [frame]);
  seeked();
  t.mock.timers.tick(100);
  assert.deepEqual(steps, [frame]);
  paint(1.533334);
  t.mock.timers.tick(40);
  assert.deepEqual(steps, [frame, frame]);
  assert.deepEqual(frameTimes, [undefined, 1.533334]);
  repeat.reset();
});

test("releasing Shift stops the hold and consumes arrow repeats until release", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { repeat, steps, finishStep } = fixture();
  repeat.keyDown(left, -frame);
  assert.equal(repeat.keyDown({ ...left, repeat: true }, -frame), true);
  finishStep();
  t.mock.timers.tick(300);
  repeat.keyUp({ key: "Shift" });
  assert.equal(repeat.keyDown({ ...left, repeat: true }), true);
  t.mock.timers.tick(500);
  assert.deepEqual(steps, [-frame, -frame]);
  repeat.keyUp(left);
  assert.equal(repeat.keyDown(left), false);
});

test("a seek with no paint can continue, and the clip boundary stops the hold", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { repeat, steps, frames, seeked, finishStep, setBoundary } = fixture();
  repeat.keyDown(right, frame);
  seeked();
  t.mock.timers.tick(300);
  t.mock.timers.tick(300);
  assert.deepEqual(steps, [frame, frame]);
  finishStep();
  setBoundary();
  t.mock.timers.tick(100);
  assert.equal(steps.length, 2);
  assert.equal(frames.size, 0);
});
