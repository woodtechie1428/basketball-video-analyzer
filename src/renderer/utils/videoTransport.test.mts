import assert from "node:assert/strict";
import { test } from "node:test";
import { frameStepTarget, skipForKey } from "./videoTransport.ts";

const unmodified = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };

test("the transport arrows seek and leave clip navigation keys free", () => {
  assert.equal(skipForKey({ ...unmodified, key: "ArrowLeft" })?.seconds, -5);
  assert.equal(skipForKey({ ...unmodified, key: "ArrowRight" })?.seconds, 5);
  assert.equal(skipForKey({ ...unmodified, key: "PageDown" }), undefined);
});

test("Shift steps a frame and longer seeks take priority when modifiers are combined", () => {
  const left = { ...unmodified, key: "ArrowLeft" };
  const right = { ...unmodified, key: "ArrowRight" };
  const frame = skipForKey({ ...left, shiftKey: true });
  assert.equal(frame?.seconds, -1 / 30);
  assert.equal(frame?.frame, true);
  assert.equal(skipForKey({ ...right, shiftKey: true })?.seconds, 1 / 30);
  assert.equal(skipForKey({ ...left, shiftKey: true, altKey: true })?.seconds, -30);
  assert.equal(skipForKey({ ...right, altKey: true, metaKey: true })?.seconds, 60);
  assert.equal(skipForKey({ ...left, ctrlKey: true })?.seconds, -60);
});

test("held steps use the frame that painted when its neighbor is still ahead in the requested direction", () => {
  const frame = 1 / 30;
  assert.equal(frameStepTarget(1.533333, frame, 1.500042), 1.500042 + frame + 0.001);
  assert.equal(frameStepTarget(1.533333, -frame, 1.500042), 1.500042 - frame + 0.001);
  assert.equal(frameStepTarget(2, frame, 1.5), 2 + frame);
  assert.equal(frameStepTarget(2, -frame), 2 - frame);
});
