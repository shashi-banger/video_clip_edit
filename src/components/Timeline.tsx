import React, { useRef, useCallback } from 'react';

interface TimelineProps {
  clipStart: number;
  clipEnd: number;
  videoDuration: number;
  currentTime: number;
  onSeek: (time: number) => void;
}

const Timeline: React.FC<TimelineProps> = ({
  clipStart,
  clipEnd,
  videoDuration,
  currentTime,
  onSeek,
}) => {
  const timelineRef = useRef<HTMLDivElement>(null);

  // Calculate edit limits (30 seconds before/after clip, clamped to video boundaries)
  const editStart = Math.max(0, clipStart - 30);
  const editEnd = Math.min(videoDuration, clipEnd + 30);
  const editDuration = editEnd - editStart;

  // Calculate positions as percentages of the edit range
  const clipStartPercent = ((clipStart - editStart) / editDuration) * 100;
  const clipEndPercent = ((clipEnd - editStart) / editDuration) * 100;
  const clipSpanPercent = clipEndPercent - clipStartPercent;

  // Calculate current time indicator position (only if within edit range)
  const currentTimePercent = currentTime >= editStart && currentTime <= editEnd
    ? ((currentTime - editStart) / editDuration) * 100
    : null;

  const handleTimelineClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!timelineRef.current) return;

    const rect = timelineRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickPercent = (clickX / rect.width) * 100;

    // Only allow seeking within the clip span (blue portion)
    if (clickPercent >= clipStartPercent && clickPercent <= clipEndPercent) {
      const seekTime = editStart + (clickPercent / 100) * editDuration;
      // Clamp to clip boundaries
      const clampedTime = Math.max(clipStart, Math.min(clipEnd - 0.001, seekTime));
      onSeek(clampedTime);
    }
  }, [editStart, editDuration, clipStart, clipEnd, clipStartPercent, clipEndPercent, onSeek]);

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="w-full space-y-2">
      {/* Timeline */}
      <div
        ref={timelineRef}
        className="relative h-8 bg-neutral-700 rounded-lg overflow-hidden cursor-pointer"
        onClick={handleTimelineClick}
      >
        {/* Gray edit limit background (already visible as the parent bg) */}

        {/* Blue clip span */}
        <div
          className="absolute top-0 h-full bg-blue-500 hover:bg-blue-600 transition-colors"
          style={{
            left: `${clipStartPercent}%`,
            width: `${clipSpanPercent}%`,
          }}
        />

        {/* Current time indicator */}
        {currentTimePercent !== null && (
          <div
            className="absolute top-0 h-full w-0.5 bg-white shadow-lg z-10"
            style={{
              left: `${currentTimePercent}%`,
            }}
          />
        )}
      </div>

      {/* Time labels */}
      <div className="flex justify-between text-xs text-neutral-400 font-mono px-1">
        <span>{formatTime(editStart)}</span>
        <div className="flex gap-4">
          <span className="text-blue-400">Clip: {formatTime(clipStart)} - {formatTime(clipEnd)}</span>
        </div>
        <span>{formatTime(editEnd)}</span>
      </div>
    </div>
  );
};

export default Timeline;
