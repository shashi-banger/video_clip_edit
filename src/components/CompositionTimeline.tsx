import React, { useRef, useCallback } from 'react';
import { ClipWithId } from '../types';

interface CompositionTimelineProps {
  clips: ClipWithId[];
  currentClipIndex: number;
  currentTime: number;
  onSeek: (clipIndex: number, time: number) => void;
}

const CompositionTimeline: React.FC<CompositionTimelineProps> = ({
  clips,
  currentClipIndex,
  currentTime,
  onSeek,
}) => {
  const timelineRef = useRef<HTMLDivElement>(null);

  // Color palette for clips
  const colors = [
    'bg-pink-400',
    'bg-blue-400',
    'bg-yellow-400',
    'bg-green-400',
    'bg-purple-400',
    'bg-orange-400',
    'bg-teal-400',
    'bg-red-400',
  ];

  // Calculate total duration of all clips
  const totalDuration = clips.reduce((sum, clip) => {
    return sum + (clip.end_pts_timestamp - clip.start_pts_timestamp);
  }, 0);

  // Calculate cumulative durations for positioning
  const clipData = clips.map((clip, index) => {
    const duration = clip.end_pts_timestamp - clip.start_pts_timestamp;
    const widthPercent = (duration / totalDuration) * 100;

    // Calculate start position (cumulative)
    const startPercent = clips.slice(0, index).reduce((sum, c) => {
      return sum + ((c.end_pts_timestamp - c.start_pts_timestamp) / totalDuration) * 100;
    }, 0);

    return {
      clip,
      duration,
      widthPercent,
      startPercent,
      color: colors[index % colors.length],
    };
  });

  // Calculate current playback position as percentage
  const getCurrentPosition = (): number => {
    let cumulativeTime = 0;
    for (let i = 0; i < currentClipIndex; i++) {
      cumulativeTime += clips[i].end_pts_timestamp - clips[i].start_pts_timestamp;
    }

    if (currentClipIndex < clips.length) {
      const currentClip = clips[currentClipIndex];
      const timeIntoCurrentClip = currentTime - currentClip.start_pts_timestamp;
      cumulativeTime += timeIntoCurrentClip;
    }

    return (cumulativeTime / totalDuration) * 100;
  };

  const currentPosition = getCurrentPosition();

  const handleTimelineClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!timelineRef.current || clips.length === 0) return;

    const rect = timelineRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickPercent = (clickX / rect.width) * 100;

    // Find which clip was clicked
    let cumulativePercent = 0;
    for (let i = 0; i < clipData.length; i++) {
      const data = clipData[i];
      if (clickPercent >= cumulativePercent && clickPercent <= cumulativePercent + data.widthPercent) {
        // Calculate time within this clip
        const percentWithinClip = ((clickPercent - cumulativePercent) / data.widthPercent) * 100;
        const timeWithinClip = (percentWithinClip / 100) * data.duration;
        const absoluteTime = data.clip.start_pts_timestamp + timeWithinClip;

        onSeek(i, absoluteTime);
        return;
      }
      cumulativePercent += data.widthPercent;
    }
  }, [clips, clipData, onSeek]);

  if (clips.length === 0) {
    return null;
  }

  return (
    <div className="w-full space-y-2">
      {/* Timeline */}
      <div
        ref={timelineRef}
        className="relative h-8 bg-neutral-800 rounded-lg overflow-hidden cursor-pointer"
        onClick={handleTimelineClick}
      >
        {/* Clip segments */}
        {clipData.map((data, index) => (
          <div
            key={index}
            className={`absolute top-0 h-full ${data.color} hover:opacity-80 transition-opacity border-r border-neutral-900`}
            style={{
              left: `${data.startPercent}%`,
              width: `${data.widthPercent}%`,
            }}
            title={`Clip ${index + 1}: ${data.duration.toFixed(2)}s`}
          />
        ))}

        {/* Current position indicator */}
        <div
          className="absolute top-0 h-full w-0.5 bg-white shadow-lg z-10"
          style={{
            left: `${currentPosition}%`,
          }}
        />
      </div>

      {/* Time labels */}
      <div className="flex justify-between text-xs text-neutral-400 font-mono px-1">
        <span>0:00</span>
        <span className="text-blue-400">
          {clips.length} clip{clips.length !== 1 ? 's' : ''} • {totalDuration.toFixed(1)}s total
        </span>
        <span>{Math.floor(totalDuration / 60)}:{(Math.floor(totalDuration) % 60).toString().padStart(2, '0')}</span>
      </div>
    </div>
  );
};

export default CompositionTimeline;
