import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSearch } from "@fortawesome/free-solid-svg-icons";
import styles from "../styles/PresentMode.module.css";
import { Clip } from "../../types/global";
import { formatVideoSrc } from "../utils/paths";
import { findCategory, parseIds, type CategoryNode } from "../utils/clipFilters";
import { IDLE_MS, progressSegments, segmentGapPx } from "../utils/presentProgress";
import { chipInk } from "../utils/chipInk";
import { useFocusTrap } from "../hooks/useFocusTrap";
import { isPlaybackInput, useFrameStepHold } from "../hooks/useFrameStepHold";
import { formatDuration, parseVideoTime } from "../utils/format";
import { frameStepTarget, PLAYBACK_RATES, SKIPS_BACK, SKIPS_FORWARD, skipForKey, type VideoSkip } from "../utils/videoTransport";

/** Each half of the fade through black between clips. */
const FADE_MS = 160;

interface PresentModeProps {
  clips: Clip[];
  categories: CategoryNode[];
  videoWindow?: Window;
  onClose: () => void;
}

export const PresentMode: React.FC<PresentModeProps> = ({
  clips,
  categories,
  videoWindow,
  onClose,
}) => {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const activeClipButton = useRef<HTMLButtonElement>(null);
  // Keep keyboard focus within the overlay during playback.
  const trapRef = useFocusTrap(true);
  const idleTimer = useRef<number>();
  const soughtToEnd = useRef(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  // What is on screen. It catches up with currentIndex at black.
  const [displayIndex, setDisplayIndex] = useState(0);
  const [fading, setFading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [timeInput, setTimeInput] = useState("");
  const [timeInputError, setTimeInputError] = useState<string | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);

  const currentClip = clips[displayIndex];
  const canSeek = duration > 0 && currentIndex === displayIndex;
  const clipFraction = duration > 0 ? currentTime / duration : 0;

  useEffect(() => {
    if (currentIndex === displayIndex) {
      // Next then Previous inside one fade lands back here with the stage still black.
      setFading(false);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplayIndex(currentIndex);
      return;
    }
    setFading(true);
    const timer = window.setTimeout(() => {
      setDisplayIndex(currentIndex);
      setFading(false);
    }, FADE_MS);
    return () => window.clearTimeout(timer);
  }, [currentIndex, displayIndex]);

  // Subcategories live under their parent, so look in both levels.
  const getClipCategories = useCallback(
    (clip: Clip): CategoryNode[] =>
      parseIds(clip.categories)
        .map(id => findCategory(categories, id))
        .filter((cat): cat is CategoryNode => cat !== undefined),
    [categories],
  );

  const goToNext = useCallback(() => {
    setCurrentIndex(prev => (prev < clips.length - 1 ? prev + 1 : prev));
  }, [clips.length]);

  const goToPrev = useCallback(() => {
    setCurrentIndex(prev => (prev > 0 ? prev - 1 : prev));
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, []);

  const seek = useCallback((time: number, pause = false): boolean => {
    const video = videoRef.current;
    if (!video || !canSeek || !Number.isFinite(video.duration) || !Number.isFinite(time)) return false;

    // Use the cut file's runtime. Burned-in drawing pauses can extend it.
    const target = Math.min(video.duration, Math.max(0, time));
    soughtToEnd.current = target === video.duration;
    // An explicit seek to the end should leave this clip on screen.
    if (pause || soughtToEnd.current) video.pause();
    if (target === video.currentTime) return false;
    video.currentTime = target;
    setCurrentTime(target);
    return true;
  }, [canSeek]);

  const runSkip = useCallback(({ seconds, frame }: VideoSkip) => {
    const video = videoRef.current;
    return video ? seek(video.currentTime + seconds, frame) : false;
  }, [seek]);

  const jumpToTime = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const time = parseVideoTime(timeInput);
    if (time === null) {
      setTimeInputError("app.video.timeSearch.invalidFormat");
    } else if (time > duration) {
      setTimeInputError("app.video.timeSearch.timeExceedsVideo");
    } else {
      seek(time);
      setTimeInput("");
      setTimeInputError(null);
    }
  };

  const changeRate = (rate: number) => {
    const video = videoRef.current;
    if (!video) return;
    setPlaybackRate(rate);
    // Loading the next file restores defaultPlaybackRate on this element.
    video.defaultPlaybackRate = rate;
    video.playbackRate = rate;
  };

  const wake = useCallback(() => {
    if (videoWindow) return;
    setControlsVisible(true);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setControlsVisible(false), IDLE_MS);
  }, [videoWindow]);

  const frameHold = useFrameStepHold(videoRef, (seconds, lastFrameTime) => {
    wake();
    const video = videoRef.current;
    return video ? seek(frameStepTarget(video.currentTime, seconds, lastFrameTime), true) : false;
  });

  useEffect(() => frameHold.stop(), [currentIndex, frameHold]);

  // Each clip shows its caption for a moment, auto-advance included.
  useEffect(() => {
    wake();
    return () => window.clearTimeout(idleTimer.current);
  }, [displayIndex, wake]);

  useEffect(() => {
    if (videoWindow) activeClipButton.current?.scrollIntoView({ block: "nearest" });
  }, [displayIndex, videoWindow]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    soughtToEnd.current = false;
    setCurrentTime(0);
    setDuration(0);
    setTimeInput("");
    setTimeInputError(null);
    video.load();
    video.play().catch(() => {
      // Autoplay can be interrupted; ignore
    });
  }, [displayIndex]);

  const handleEnded = useCallback((event: React.SyntheticEvent<HTMLVideoElement>) => {
    setIsPlaying(false);
    // During a fade the clip on screen is not the current one; advancing
    // from it would skip the clip the fade is heading to.
    if (autoAdvance && !soughtToEnd.current && event.currentTarget.ended && currentIndex === displayIndex) {
      goToNext();
    }
  }, [autoAdvance, currentIndex, displayIndex, goToNext]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      wake();
      if (e.key === "Tab") return; // The dialog's focus trap handles Tab.
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        onClose();
        return;
      }
      // Let the seek field, slider, speed picker and focused buttons behave natively.
      const target = e.target;
      if (
        isPlaybackInput(target) ||
        (target instanceof HTMLButtonElement && (e.key === " " || e.key === "Enter"))
      ) return;

      // Keep the recording player's document shortcuts from running behind the dialog.
      e.stopPropagation();
      const skip = skipForKey(e);
      if (frameHold.keyDown(e, skip?.frame ? skip.seconds : undefined)) {
        e.preventDefault();
      } else if (skip) {
        e.preventDefault();
        runSkip(skip);
      } else if (e.key === " ") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "PageUp" || e.key === "PageDown") {
        e.preventDefault();
        if (e.key === "PageUp") goToPrev();
        else goToNext();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose, togglePlay, goToNext, goToPrev, runSkip, wake, frameHold]);

  if (!currentClip) {
    return null;
  }

  const counter = t("app.present.clipCounter", {
    current: displayIndex + 1,
    total: clips.length,
  });
  // Split around the number so it can print in paper while the words stay muted.
  const [counterBefore, counterAfter = ""] = t("app.present.clipCounter", {
    current: "{n}",
    total: clips.length,
  }).split("{n}");
  const playLabel = isPlaying ? t("app.buttons.pause") : t("app.buttons.play");
  const video = (
    <video
      ref={videoRef}
      className={styles.video}
      style={videoWindow ? {
        display: "block",
        width: "100vw",
        height: "100vh",
        objectFit: "contain",
        opacity: fading ? 0 : 1,
        transition: `opacity ${FADE_MS}ms`,
      } : undefined}
      src={formatVideoSrc(currentClip.output_path)}
      onPlay={() => {
        frameHold.stop();
        soughtToEnd.current = false;
        setIsPlaying(true);
      }}
      onPause={() => setIsPlaying(false)}
      onEnded={handleEnded}
      onLoadedMetadata={e => {
        const length = e.currentTarget.duration;
        setDuration(Number.isFinite(length) ? length : 0);
      }}
      onTimeUpdate={e => setCurrentTime(e.currentTarget.currentTime)}
      autoPlay
    />
  );

  // The clip library sets container-type: inline-size, which makes it the
  // containing block for fixed descendants. Portal to body so inset: 0
  // resolves against the viewport instead of the side panel.
  return createPortal(
    <div
      ref={trapRef}
      className={`${styles.presentMode} ${videoWindow ? styles.tvController : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="present-clip-title"
      data-idle={controlsVisible || videoWindow ? undefined : ""}
      onPointerMove={wake}
      onKeyDown={e => e.stopPropagation()}
      // A mouse click leaves focus where it was: a clicked button would turn
      // focus-visible on the next arrow key and pin the controls on screen.
      onMouseDown={e => {
        if ((e.target as Element).closest("button")) e.preventDefault();
      }}
    >
      <button
        type="button"
        className={`${styles.iconBtn} ${styles.exitBtn}`}
        onClick={onClose}
        aria-label={t("app.present.exit")}
        title={t("app.present.exit")}
      >
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>

      {/* Opening focus lands here, not on Exit: a focused Exit turns
          focus-visible on the first arrow key and would never hide. */}
      <div className={styles.stage} tabIndex={-1} data-autofocus data-fading={fading || undefined}>
        {videoWindow ? (
          <>
            {createPortal(
              <>
                {video}
                <div aria-hidden="true" style={{
                  position: "fixed", inset: "0 0 auto", height: 24, WebkitAppRegion: "drag",
                } as React.CSSProperties} />
              </>,
              videoWindow.document.body,
            )}
            <div className={styles.tvHelp}>
              <p>{t("app.present.tvHelp", { windowName: t("app.present.videoWindow") })}</p>
              <button type="button" className={styles.showVideoWindow} onClick={() => videoWindow.focus()}>
                {t("app.present.showVideoWindow")}
              </button>
            </div>
          </>
        ) : (
          <div className={styles.frame}>{video}</div>
        )}

        <div
          className={styles.progress}
          style={{ gap: segmentGapPx(clips.length) }}
          role="progressbar"
          aria-label={counter}
          aria-valuemin={1}
          aria-valuemax={clips.length}
          aria-valuenow={displayIndex + 1}
        >
          {progressSegments(clips.length, displayIndex, clipFraction).map((segment, i) => (
            <span key={i} className={`${styles.segment} ${styles[segment.state]}`}>
              {segment.state === "current" && (
                <span className={styles.segmentFill} style={{ width: `${segment.fill * 100}%` }} />
              )}
            </span>
          ))}
        </div>

        <div className={styles.caption}>
          <div className={styles.captionLine}>
            <p className={styles.counter}>
              {counterBefore}
              <span className={styles.counterNumber}>{displayIndex + 1}</span>
              {counterAfter}
            </p>
            {getClipCategories(currentClip).map(category => (
              <span
                key={category.id}
                className={styles.categoryChip}
                style={{ backgroundColor: category.color, color: chipInk(category.color) }}
              >
                {category.name}
              </span>
            ))}
          </div>
          <h2 id="present-clip-title" className={styles.clipTitle}>{currentClip.title}</h2>

          <div className={styles.controlStack}>
            <div className={styles.seekRow}>
              <input
                type="range"
                className={styles.scrubber}
                min={0}
                max={duration}
                step="any"
                value={Math.min(currentTime, duration)}
                disabled={!canSeek}
                onChange={e => seek(e.currentTarget.valueAsNumber)}
                aria-label={t("app.timeline.currentPosition")}
                aria-valuetext={`${formatDuration(currentTime)} / ${formatDuration(duration)}`}
              />
              <span className={styles.timeReadout}>
                {formatDuration(currentTime)} / {formatDuration(duration)}
              </span>
              <form className={styles.timeSearch} onSubmit={jumpToTime}>
                <input
                  type="text"
                  value={timeInput}
                  onChange={e => {
                    setTimeInput(e.currentTarget.value);
                    setTimeInputError(null);
                  }}
                  placeholder="0:00"
                  title={t("app.video.timeSearch.tooltip")}
                  aria-label={t("app.video.timeSearch.jumpToTime")}
                  aria-invalid={timeInputError !== null}
                  disabled={!canSeek}
                />
                <button
                  type="submit"
                  className={styles.iconBtn}
                  disabled={!canSeek || !timeInput.trim()}
                  title={t("app.video.timeSearch.jumpToTime")}
                  aria-label={t("app.video.timeSearch.jumpToTime")}
                >
                  <FontAwesomeIcon icon={faSearch} />
                </button>
                {timeInputError && <span className={styles.timeSearchError} role="alert">{t(timeInputError)}</span>}
              </form>
            </div>
            <div className={styles.controls}>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={goToPrev}
                disabled={currentIndex === 0}
                title={`${t("app.present.previous")} (Page ↑)`}
                aria-label={t("app.present.previous")}
                aria-keyshortcuts="PageUp"
              >
                <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                  <path d="M6 5v14" stroke="currentColor" strokeWidth="2" />
                  <path d="M19 5.5v13L9 12z" fill="currentColor" />
                </svg>
              </button>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={togglePlay}
                title={playLabel}
                aria-label={playLabel}
              >
                {isPlaying ? (
                  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" className={styles.pauseIcon}>
                    <rect x="6" y="4" width="4" height="16" />
                    <rect x="14" y="4" width="4" height="16" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                    <path d="M7 4.5v15L19 12z" fill="currentColor" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={goToNext}
                disabled={currentIndex === clips.length - 1}
                title={`${t("app.present.next")} (Page ↓)`}
                aria-label={t("app.present.next")}
                aria-keyshortcuts="PageDown"
              >
                <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                  <path d="M18 5v14" stroke="currentColor" strokeWidth="2" />
                  <path d="M5 5.5v13L15 12z" fill="currentColor" />
                </svg>
              </button>
              <div className={styles.skipGroup}>
                {[...SKIPS_BACK, ...SKIPS_FORWARD].map(skip => (
                  <button
                    key={skip.key}
                    type="button"
                    className={`${styles.iconBtn} ${styles.skipBtn}`}
                    onClick={() => runSkip(skip)}
                    title={t(skip.title)}
                    aria-label={t(skip.title)}
                    disabled={!canSeek}
                  >
                    {skip.text}
                  </button>
                ))}
              </div>
              <select
                className={styles.speed}
                value={playbackRate}
                onChange={e => changeRate(Number(e.currentTarget.value))}
                aria-label={t("app.video.playbackSpeed")}
                title={t("app.video.playbackSpeed")}
              >
                {PLAYBACK_RATES.map(rate => <option key={rate} value={rate}>{rate}x</option>)}
              </select>
              <button
                type="button"
                role="switch"
                aria-checked={autoAdvance}
                className={styles.switch}
                onClick={() => setAutoAdvance(prev => !prev)}
              >
                {t("app.present.autoAdvance")}
                <span aria-hidden="true" className={styles.switchTrack}>
                  <span className={styles.switchKnob} />
                </span>
                <span aria-hidden="true" className={styles.switchState}>
                  {t(autoAdvance ? "app.present.on" : "app.present.off")}
                </span>
              </button>
            </div>
          </div>
        </div>
        {videoWindow && (
          <ol className={styles.playlist} aria-label={t("app.clips.library")}>
            {clips.map((clip, index) => (
              <li key={clip.id}>
                <button
                  type="button"
                  ref={index === displayIndex ? activeClipButton : undefined}
                  aria-current={index === displayIndex ? "true" : undefined}
                  onClick={() => setCurrentIndex(index)}
                >
                  <span>{clip.title}</span>
                  <span className={styles.playlistDuration}>{formatDuration(clip.duration)}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>,
    document.body
  );
};
