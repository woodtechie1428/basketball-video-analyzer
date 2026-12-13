export const projectPlaybackKey = (projectId: number, recordingId?: number) =>
  recordingId === undefined ? `projectPlayback:${projectId}` : `projectPlayback:${projectId}:${recordingId}`;

export const activeRecordingKey = (projectId: number) => `activeRecording:${projectId}`;

/** Keep a recording selected even if none of the project's source files are available. */
export const chooseProjectRecording = <T extends { video_path: string }>(
  recordings: readonly T[],
  preferred: T | undefined,
  exists: Record<string, boolean>,
): T | undefined =>
  preferred && exists[preferred.video_path]
    ? preferred
    : recordings.find(recording => exists[recording.video_path]) ?? preferred ?? recordings[0];

export const resumePosition = (saved: unknown, duration: number): number =>
  typeof saved === "number" && Number.isFinite(saved) && saved > 0 && saved < duration
    ? saved
    : 0;

export const projectPrefKeys = (projectId: number, recordingIds: number[]): string[] => [
  projectPlaybackKey(projectId),
  ...recordingIds.map(id => projectPlaybackKey(projectId, id)),
  activeRecordingKey(projectId),
];
