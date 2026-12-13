import assert from "node:assert/strict";
import { test } from "node:test";
import { activeRecordingKey, chooseProjectRecording, projectPlaybackKey, projectPrefKeys, resumePosition } from "./projectPlayback.ts";

test("shares no playback key between projects or recordings", () => {
  const keys = [projectPlaybackKey(1), projectPlaybackKey(2), projectPlaybackKey(12),
    projectPlaybackKey(1, 2), projectPlaybackKey(1, 5), projectPlaybackKey(1, 6), activeRecordingKey(1)];
  assert.equal(new Set(keys).size, keys.length);
});

test("lists every stored key of a project and none of another's", () => {
  assert.deepEqual(projectPrefKeys(1, [5, 6]), [
    projectPlaybackKey(1), projectPlaybackKey(1, 5), projectPlaybackKey(1, 6), activeRecordingKey(1),
  ]);
  assert.ok(!projectPrefKeys(1, [5]).includes(projectPlaybackKey(2, 5)));
});

test("resumes an unfinished video with a valid saved position", () => {
  assert.equal(resumePosition(18.5, 20), 18.5);
  for (const saved of [null, "18", -1, 0, NaN, Infinity, 20, 25]) {
    assert.equal(resumePosition(saved, 20), 0);
  }
});

test("opens the preferred recording when it exists and falls back to another playable recording", () => {
  const first = { video_path: "/games/first.mp4" };
  const preferred = { video_path: "/games/last-opened.mp4" };
  const recordings = [first, preferred];
  assert.equal(chooseProjectRecording(recordings, preferred, { [first.video_path]: true, [preferred.video_path]: true }), preferred);
  assert.equal(chooseProjectRecording(recordings, preferred, { [first.video_path]: true, [preferred.video_path]: false }), first);
});

test("keeps a recording selected when opening a project with only missing sources", () => {
  const first = { video_path: "/games/first.mp4" };
  const preferred = { video_path: "/games/last-opened.mp4" };
  assert.equal(chooseProjectRecording([first, preferred], preferred, {}), preferred);
  assert.equal(chooseProjectRecording([first], undefined, {}), first);
});
