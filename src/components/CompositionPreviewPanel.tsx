import React, { useEffect, useRef, useState, useCallback } from 'react';
import Hls from 'hls.js';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { ClipWithId } from '../types';
import { getFirstNWords, formatTimestampHMS } from '../utils';
import CompositionTimeline from './CompositionTimeline';

interface CompositionPreviewPanelProps {
  clips: ClipWithId[];
  videoUrl: string;
  onShowToast: (message: string, type?: 'error' | 'success' | 'info') => void;
  resetTrigger: number; // Increment this to reset the player
}

const CompositionPreviewPanel: React.FC<CompositionPreviewPanelProps> = ({
  clips,
  videoUrl,
  onShowToast,
  resetTrigger,
}) => {
  const videoRef1 = useRef<HTMLVideoElement>(null);
  const videoRef2 = useRef<HTMLVideoElement>(null);
  const hls1Ref = useRef<Hls | null>(null);
  const hls2Ref = useRef<Hls | null>(null);

  // Web Audio API refs for volume control
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNode1Ref = useRef<GainNode | null>(null);
  const gainNode2Ref = useRef<GainNode | null>(null);
  const source1Ref = useRef<MediaElementAudioSourceNode | null>(null);
  const source2Ref = useRef<MediaElementAudioSourceNode | null>(null);

  const [activePlayerId, setActivePlayerId] = useState<1 | 2>(1);
  const [currentClipIndex, setCurrentClipIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isHlsReady, setIsHlsReady] = useState(false);
  const [videoOpacity, setVideoOpacity] = useState(1);
  const [currentAbsoluteTime, setCurrentAbsoluteTime] = useState(0);
  const [fadeEnabled, setFadeEnabled] = useState(true);

  // PTS offset correction (video start time offset)
  const [videoStartOffset, setVideoStartOffset] = useState<number | null>(null);
  const offsetDetectedRef = useRef(false); // Track if offset has been detected to prevent overwriting

  const requestRef = useRef<number>();
  const switchingRef = useRef(false);

  // Track actual audio playback timing for each clip
  const clipPlaybackStartTimeRef = useRef<number | null>(null);
  const clipPlaybackEndTimeRef = useRef<number | null>(null);
  const clipScheduledSamplesRef = useRef<number>(0);
  const currentClipIdRef = useRef<number | null>(null);

  const FADE_DURATION = 0.5; // seconds

  // Helper function to convert absolute PTS to video time
  const ptsToVideoTime = useCallback((pts: number): number => {
    return videoStartOffset !== null ? pts - videoStartOffset : pts;
  }, [videoStartOffset]);

  // Helper function to convert video time to absolute PTS
  const videoTimeToPts = useCallback((videoTime: number): number => {
    return videoStartOffset !== null ? videoTime + videoStartOffset : videoTime;
  }, [videoStartOffset]);

  // Get selected clips sorted by start timestamp - memoize to prevent unnecessary re-renders
  const selectedClips = React.useMemo(() =>
    clips
      .filter(c => c.selectedForComposition)
      .sort((a, b) => a.start_pts_timestamp - b.start_pts_timestamp),
    [clips]
  );

  // Reset when resetTrigger changes
  useEffect(() => {
    setIsPlaying(false);
    setCurrentClipIndex(0);
    setActivePlayerId(1);
    setProgress(0);
    setVideoOpacity(1);
    setCurrentAbsoluteTime(0);
    switchingRef.current = false;

    if (videoRef1.current) videoRef1.current.pause();
    if (videoRef2.current) videoRef2.current.pause();
  }, [resetTrigger]);

  // Initialize HLS and Web Audio API
  useEffect(() => {
    const video1 = videoRef1.current;
    const video2 = videoRef2.current;
    if (!video1 || !video2) return;

    setIsHlsReady(false);

    // Initialize Web Audio API for volume control
    // Guard: createMediaElementSource can only be called once per element,
    // so skip if already initialized (important for React StrictMode double-invoke)
    if (!audioCtxRef.current) {
      try {
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        audioCtxRef.current = audioCtx;

        // Create audio sources and gain nodes
        const source1 = audioCtx.createMediaElementSource(video1);
        const source2 = audioCtx.createMediaElementSource(video2);
        const gainNode1 = audioCtx.createGain();
        const gainNode2 = audioCtx.createGain();

        // Connect: source -> gain -> destination
        source1.connect(gainNode1);
        gainNode1.connect(audioCtx.destination);
        source2.connect(gainNode2);
        gainNode2.connect(audioCtx.destination);

        // Store references
        source1Ref.current = source1;
        source2Ref.current = source2;
        gainNode1Ref.current = gainNode1;
        gainNode2Ref.current = gainNode2;

        // Set initial gain values
        gainNode1.gain.value = 1.0;
        gainNode2.gain.value = 1.0;
      } catch (error) {
        console.error('Web Audio API initialization failed:', error);
      }
    }

    let readyCount = 0;
    const checkBothReady = () => {
      readyCount++;
      if (readyCount === 2) {
        console.log('Both HLS players ready for composition');
        // Note: Offset will be detected via LEVEL_LOADED event
        // If offset is already set, mark as ready
        if (videoStartOffset !== null) {
          setIsHlsReady(true);
        }
      }
    };

    if (Hls.isSupported()) {
      // Initialize HLS for video 1
      const hls1 = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 30,
        maxBufferLength: 30,
      });

      // Register event handlers BEFORE loading source
      // Extract PTS offset using INIT_PTS_FOUND event (fires when initial PTS is discovered)
      // This is the AUTHORITATIVE source - always process it even if fallback already ran
      hls1.on(Hls.Events.INIT_PTS_FOUND, (_event, data) => {
        const ptsRaw = data.initPTS;
        const timescale = data.timescale || 90000; // Default to 90000 for MPEG-TS

        console.log('Composition: INIT_PTS_FOUND event. Raw PTS:', ptsRaw, 'Timescale:', timescale);
        console.log('Composition: Full data:', data);

        if (ptsRaw !== undefined && ptsRaw !== null && !isNaN(ptsRaw)) {
          // Convert from timescale units to seconds
          const ptsOffset = ptsRaw / timescale;
          console.log('Composition: Converted PTS offset (seconds):', ptsOffset, '=', ptsRaw, '/', timescale);
          console.log('Composition: This will OVERWRITE any fallback value');
          setVideoStartOffset(ptsOffset);
          offsetDetectedRef.current = true; // Mark as detected
          setIsHlsReady(true);
        }
      });

      // Fallback: Try to extract from level details
      hls1.on(Hls.Events.LEVEL_LOADED, (_event, data) => {
        console.log('Composition: LEVEL_LOADED event. Offset already detected:', offsetDetectedRef.current);

        // Only use as fallback if INIT_PTS_FOUND didn't work
        if (!offsetDetectedRef.current && data.details && data.details.fragments.length > 0) {
          const firstFragment = data.details.fragments[0];
          console.log('Composition: First fragment:', {
            start: firstFragment.start,
            startPTS: firstFragment.startPTS,
            startDTS: firstFragment.startDTS,
            duration: firstFragment.duration
          });

          if (firstFragment.start !== undefined) {
            const ptsOffset = firstFragment.start;
            console.log('Composition: Using fragment.start as fallback PTS offset:', ptsOffset);
            setVideoStartOffset(ptsOffset);
            offsetDetectedRef.current = true; // Mark as detected
            setIsHlsReady(true);
          }
        }
      });

      hls1.on(Hls.Events.MANIFEST_PARSED, () => checkBothReady());
      hls1.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          console.error('HLS1 Error:', data);
        }
      });
      hls1Ref.current = hls1;

      // Load source and attach media AFTER registering all event handlers
      hls1.loadSource(videoUrl);
      hls1.attachMedia(video1);

      // Initialize HLS for video 2
      const hls2 = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 30,
        maxBufferLength: 30,
      });
      hls2.on(Hls.Events.MANIFEST_PARSED, () => checkBothReady());
      hls2.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          console.error('HLS2 Error:', data);
        }
      });
      hls2Ref.current = hls2;

      // Load source and attach media AFTER registering all event handlers
      hls2.loadSource(videoUrl);
      hls2.attachMedia(video2);
    } else if (video1.canPlayType('application/vnd.apple.mpegurl')) {
      video1.src = videoUrl;
      video2.src = videoUrl;
      const handleMetadata = () => {
        if (videoStartOffset === null) {
          video1.currentTime = 0;
          const handleSeeked = () => {
            const actualStartTime = video1.currentTime;
            setVideoStartOffset(actualStartTime);
            video1.removeEventListener('seeked', handleSeeked);
          };
          video1.addEventListener('seeked', handleSeeked);
        }
      };
      video1.addEventListener('loadedmetadata', () => {
        handleMetadata();
        checkBothReady();
      });
      video2.addEventListener('loadedmetadata', checkBothReady);
    }

    return () => {
      hls1Ref.current?.destroy();
      hls2Ref.current?.destroy();
      hls1Ref.current = null;
      hls2Ref.current = null;
    };
  }, [videoUrl]);

  // Easing function for smooth fade (ease-in-out sine)
  const easeInOutSine = (t: number): number => {
    return -(Math.cos(Math.PI * t) - 1) / 2;
  };

  // Calculate fade factor based on position within clip
  const calculateFade = useCallback((currentTime: number, clipStart: number, clipEnd: number): number => {
    // If fade is disabled, always return full opacity/volume
    if (!fadeEnabled) {
      return 1.0;
    }

    const timeIntoClip = currentTime - clipStart;
    const timeUntilEnd = clipEnd - currentTime;
    const clipDuration = clipEnd - clipStart;

    // Don't apply fade if clip is too short
    if (clipDuration < FADE_DURATION * 2) {
      return 1.0;
    }

    // Fade in during first 0.5 seconds (with easing)
    if (timeIntoClip < FADE_DURATION) {
      const linearProgress = timeIntoClip / FADE_DURATION;
      return easeInOutSine(linearProgress);
    }

    // Fade out during last 0.5 seconds (with easing)
    if (timeUntilEnd < FADE_DURATION) {
      const linearProgress = timeUntilEnd / FADE_DURATION;
      return easeInOutSine(linearProgress);
    }

    // Full volume/opacity in the middle
    return 1.0;
  }, [FADE_DURATION, fadeEnabled]);

  // Apply fade to video and audio
  const applyFade = useCallback((fadeValue: number, playerNum: 1 | 2) => {
    // Apply video opacity
    setVideoOpacity(fadeValue);

    // Apply audio gain
    const gainNode = playerNum === 1 ? gainNode1Ref.current : gainNode2Ref.current;
    if (gainNode && audioCtxRef.current) {
      gainNode.gain.value = fadeValue;
    }
  }, []);

  // Preload clip
  const preloadClip = useCallback((playerNum: 1 | 2, clipIndex: number) => {
    if (clipIndex >= selectedClips.length || videoStartOffset === null) return;

    const video = playerNum === 1 ? videoRef1.current : videoRef2.current;
    if (!video) return;

    const clip = selectedClips[clipIndex];
    const videoTime = ptsToVideoTime(clip.start_pts_timestamp);

    // Seek to the clip start time (converted from PTS)
    if (video.readyState >= 2) {
      video.currentTime = videoTime;
    } else {
      // Wait for video to be ready before seeking
      const onLoadedData = () => {
        video.currentTime = videoTime;
        video.removeEventListener('loadeddata', onLoadedData);
      };
      video.addEventListener('loadeddata', onLoadedData);
    }
  }, [selectedClips, videoStartOffset, ptsToVideoTime]);

  // Initial setup - only run when HLS is ready and clips change
  useEffect(() => {
    if (selectedClips.length > 0 && isHlsReady) {
      console.log('CompositionPreview: Initializing with', selectedClips.length, 'clips');
      setCurrentClipIndex(0);
      setActivePlayerId(1);

      // Small delay to ensure HLS is fully ready
      setTimeout(() => {
        console.log('CompositionPreview: Preloading clips');
        preloadClip(1, 0);
        if (selectedClips.length > 1) {
          preloadClip(2, 1);
        }
      }, 100);
    }
  }, [selectedClips, isHlsReady, preloadClip]);

  // Seamless playback loop
  const tick = useCallback(() => {
    if (!isPlaying || selectedClips.length === 0 || videoStartOffset === null) return;

    const activeVideo = activePlayerId === 1 ? videoRef1.current : videoRef2.current;
    const currentClip = selectedClips[currentClipIndex];

    if (activeVideo && currentClip) {
      // Convert video time to PTS for calculations
      const currentPts = videoTimeToPts(activeVideo.currentTime);

      const duration = currentClip.end_pts_timestamp - currentClip.start_pts_timestamp;
      const elapsed = currentPts - currentClip.start_pts_timestamp;
      setProgress(Math.min(100, Math.max(0, (elapsed / duration) * 100)));

      // Update current absolute time for timeline (in PTS)
      setCurrentAbsoluteTime(currentPts);

      // Calculate and apply fade (using PTS values)
      const fadeValue = calculateFade(
        currentPts,
        currentClip.start_pts_timestamp,
        currentClip.end_pts_timestamp
      );
      applyFade(fadeValue, activePlayerId);

      // Switch clips only when we've reached or passed the end timestamp
      if (currentPts >= currentClip.end_pts_timestamp && !switchingRef.current) {
        // Immediately pause the current video at the exact end point
        // to prevent playing past the clip boundary while switching
        const endVideoTime = ptsToVideoTime(currentClip.end_pts_timestamp);
        if (activeVideo.currentTime > endVideoTime) {
          activeVideo.currentTime = endVideoTime;
        }
        activeVideo.pause();

        // Now switch to the next clip
        handleClipSwitch();
      }
    }

    requestRef.current = requestAnimationFrame(tick);
  }, [activePlayerId, currentClipIndex, selectedClips, isPlaying, calculateFade, applyFade, videoStartOffset, videoTimeToPts]);

  const handleClipSwitch = async () => {
    const nextIndex = currentClipIndex + 1;

    if (nextIndex >= selectedClips.length) {
      // End of composition
      setIsPlaying(false);
      if (videoRef1.current) videoRef1.current.pause();
      if (videoRef2.current) videoRef2.current.pause();
      // Mute all audio
      if (gainNode1Ref.current && audioCtxRef.current) {
        gainNode1Ref.current.gain.setValueAtTime(0, audioCtxRef.current.currentTime);
      }
      if (gainNode2Ref.current && audioCtxRef.current) {
        gainNode2Ref.current.gain.setValueAtTime(0, audioCtxRef.current.currentTime);
      }
      return;
    }

    switchingRef.current = true;

    const nextPlayerId = activePlayerId === 1 ? 2 : 1;
    const nextVideo = activePlayerId === 1 ? videoRef2.current : videoRef1.current;
    const nextGainNode = activePlayerId === 1 ? gainNode2Ref.current : gainNode1Ref.current;
    const audioCtx = audioCtxRef.current;

    if (nextVideo && nextGainNode && audioCtx && videoStartOffset !== null) {
      try {
        // Previous video is already paused at exact end point by tick function
        const nextClip = selectedClips[nextIndex];

        // Calculate audio timing for next clip
        const videoStartDelay = 0.02; // Small delay for video to start
        const playStartTime = audioCtx.currentTime + videoStartDelay;
        const startVideoTime = ptsToVideoTime(nextClip.start_pts_timestamp);
        const endVideoTime = ptsToVideoTime(nextClip.end_pts_timestamp);
        const clipDuration = endVideoTime - startVideoTime;
        const audioEndTime = playStartTime + clipDuration;

        // Schedule sample-accurate gain for next clip
        nextGainNode.gain.cancelScheduledValues(audioCtx.currentTime);
        nextGainNode.gain.setValueAtTime(0, audioCtx.currentTime);
        nextGainNode.gain.setValueAtTime(1, playStartTime);
        nextGainNode.gain.setValueAtTime(1, audioEndTime);
        nextGainNode.gain.setValueAtTime(0, audioEndTime);

        // Calculate exact number of samples
        const sampleRate = audioCtx.sampleRate;
        const totalSamples = Math.floor(clipDuration * sampleRate);

        // Log actual samples from previous clip before switching
        if (clipPlaybackStartTimeRef.current !== null && clipPlaybackEndTimeRef.current !== null && currentClipIdRef.current !== null) {
          const actualDuration = clipPlaybackEndTimeRef.current - clipPlaybackStartTimeRef.current;
          const actualSamplesPlayed = Math.floor(actualDuration * sampleRate);

          console.log(`━━━ COMPOSITION CLIP ENDED ━━━`);
          console.log(`Previous Clip ID: ${currentClipIdRef.current}`);
          console.log(`Scheduled samples: ${clipScheduledSamplesRef.current.toLocaleString()} samples`);
          console.log(`ACTUAL samples played: ${actualSamplesPlayed.toLocaleString()} samples`);
          console.log(`Actual duration: ${actualDuration.toFixed(6)}s`);
          console.log(`Difference: ${(actualSamplesPlayed - clipScheduledSamplesRef.current).toLocaleString()} samples`);
        }

        // Store timing for new clip
        clipPlaybackStartTimeRef.current = playStartTime;
        clipPlaybackEndTimeRef.current = audioEndTime;
        clipScheduledSamplesRef.current = totalSamples;
        currentClipIdRef.current = nextClip.id;

        console.log(`━━━ COMPOSITION PLAYBACK (Clip Switch) ━━━`);
        console.log(`Switching to Clip ${nextIndex + 1}/${selectedClips.length} - ID: ${nextClip.id}`);
        console.log(`PTS Range: ${nextClip.start_pts_timestamp.toFixed(6)} → ${nextClip.end_pts_timestamp.toFixed(6)} (${clipDuration.toFixed(6)}s)`);
        console.log(`Sample Rate: ${sampleRate} Hz`);
        console.log(`SCHEDULED to play: ${totalSamples.toLocaleString()} samples`);
        console.log(`Audio scheduled: start=${playStartTime.toFixed(6)}, end=${audioEndTime.toFixed(6)}`);

        // Start the next video
        const playPromise = nextVideo.play();
        if (playPromise !== undefined) {
          await playPromise;
        }

        setActivePlayerId(nextPlayerId);
        setCurrentClipIndex(nextIndex);
        switchingRef.current = false;

        preloadClip(activePlayerId, nextIndex + 1);
      } catch (e) {
        console.error('Switching error:', e);
        setIsPlaying(false);
      }
    }
  };

  useEffect(() => {
    if (isPlaying) {
      requestRef.current = requestAnimationFrame(tick);
    } else {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    }
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [isPlaying, tick]);

  const togglePlay = () => {
    if (selectedClips.length === 0) {
      onShowToast('No clips selected for composition', 'error');
      return;
    }

    if (!isHlsReady || videoStartOffset === null) {
      onShowToast('Video is still loading, please wait...', 'info');
      return;
    }

    const activeVideo = activePlayerId === 1 ? videoRef1.current : videoRef2.current;
    const activeGainNode = activePlayerId === 1 ? gainNode1Ref.current : gainNode2Ref.current;
    const audioCtx = audioCtxRef.current;
    if (!activeVideo || !activeGainNode || !audioCtx) return;

    if (isPlaying) {
      activeVideo.pause();
      // Mute audio immediately
      activeGainNode.gain.cancelScheduledValues(audioCtx.currentTime);
      activeGainNode.gain.setValueAtTime(0, audioCtx.currentTime);
      setIsPlaying(false);
    } else {
      // Resume audio context if needed (browser requirement)
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }

      const clip = selectedClips[currentClipIndex];
      if (clip) {
        // Convert video time to PTS for comparison
        const currentPts = videoTimeToPts(activeVideo.currentTime);
        if (currentPts < clip.start_pts_timestamp - 0.5 || currentPts > clip.end_pts_timestamp) {
          // Seek to clip start (convert PTS to video time)
          activeVideo.currentTime = ptsToVideoTime(clip.start_pts_timestamp);
        }

        // Calculate exact audio timing using AudioContext time
        const videoStartDelay = 0.02; // Small delay for video to start (20ms)
        const playStartTime = audioCtx.currentTime + videoStartDelay;

        const startVideoTime = ptsToVideoTime(clip.start_pts_timestamp);
        const endVideoTime = ptsToVideoTime(clip.end_pts_timestamp);
        const currentVideoTime = activeVideo.currentTime;
        const timeIntoClip = Math.max(0, currentVideoTime - startVideoTime);
        const clipDuration = endVideoTime - startVideoTime;
        const remainingDuration = clipDuration - timeIntoClip;
        const audioEndTime = playStartTime + remainingDuration;

        // Schedule sample-accurate gain changes for this clip
        activeGainNode.gain.cancelScheduledValues(audioCtx.currentTime);
        activeGainNode.gain.setValueAtTime(0, audioCtx.currentTime);
        activeGainNode.gain.setValueAtTime(1, playStartTime);
        activeGainNode.gain.setValueAtTime(1, audioEndTime);
        activeGainNode.gain.setValueAtTime(0, audioEndTime);

        // Calculate exact number of samples
        const sampleRate = audioCtx.sampleRate;
        const totalClipDuration = clip.end_pts_timestamp - clip.start_pts_timestamp;
        const totalSamples = Math.floor(totalClipDuration * sampleRate);
        const remainingSamples = Math.floor(remainingDuration * sampleRate);

        // Store timing for actual playback verification
        clipPlaybackStartTimeRef.current = playStartTime;
        clipPlaybackEndTimeRef.current = audioEndTime;
        clipScheduledSamplesRef.current = remainingSamples;
        currentClipIdRef.current = clip.id;

        console.log(`━━━ COMPOSITION PLAYBACK STARTED (Resume) ━━━`);
        console.log(`Clip ${currentClipIndex + 1}/${selectedClips.length} - ID: ${clip.id}`);
        console.log(`PTS Range: ${clip.start_pts_timestamp.toFixed(6)} → ${clip.end_pts_timestamp.toFixed(6)} (${totalClipDuration.toFixed(6)}s)`);
        console.log(`Sample Rate: ${sampleRate} Hz`);
        console.log(`Total Clip Samples: ${totalSamples.toLocaleString()} samples`);
        console.log(`SCHEDULED to play: ${remainingSamples.toLocaleString()} samples (${remainingDuration.toFixed(6)}s)`);
        console.log(`Audio scheduled: start=${playStartTime.toFixed(6)}, end=${audioEndTime.toFixed(6)}`);
      }

      activeVideo.play().catch((err) => {
        console.error('Play error:', err);
        onShowToast('Failed to play video', 'error');
      });
      setIsPlaying(true);
    }
  };

  const handleSeek = useCallback((clipIndex: number, timePts: number) => {
    if (clipIndex < 0 || clipIndex >= selectedClips.length || videoStartOffset === null) return;

    const wasPlaying = isPlaying;

    // Pause playback during seek
    if (isPlaying) {
      const video1 = videoRef1.current;
      const video2 = videoRef2.current;
      if (video1) video1.pause();
      if (video2) video2.pause();
      setIsPlaying(false);
    }

    // Determine which player to use for the target clip
    // If seeking to a different clip, alternate players for better buffering
    let targetPlayerId: 1 | 2;
    if (clipIndex !== currentClipIndex) {
      // Use the opposite player for smoother transition
      targetPlayerId = activePlayerId === 1 ? 2 : 1;
    } else {
      // Same clip, use current player
      targetPlayerId = activePlayerId;
    }

    const targetVideo = targetPlayerId === 1 ? videoRef1.current : videoRef2.current;

    if (targetVideo) {
      // Seek to the target time (convert PTS to video time)
      const videoTime = ptsToVideoTime(timePts);
      targetVideo.currentTime = videoTime;

      // Update state
      setCurrentClipIndex(clipIndex);
      setActivePlayerId(targetPlayerId);
      setVideoOpacity(1);

      // Preload next clip in the other player
      const nextClipIndex = clipIndex + 1;
      const otherPlayerId = targetPlayerId === 1 ? 2 : 1;
      if (nextClipIndex < selectedClips.length) {
        setTimeout(() => {
          preloadClip(otherPlayerId, nextClipIndex);
        }, 100);
      }

      // Resume playback if it was playing before
      if (wasPlaying) {
        setTimeout(() => {
          targetVideo.play().then(() => {
            setIsPlaying(true);
          }).catch(console.error);
        }, 200);
      }
    }
  }, [selectedClips, isPlaying, currentClipIndex, activePlayerId, preloadClip, videoStartOffset, ptsToVideoTime]);

  const resetComposition = () => {
    // Stop playback
    setIsPlaying(false);
    if (videoRef1.current) videoRef1.current.pause();
    if (videoRef2.current) videoRef2.current.pause();

    // Reset to first clip
    setCurrentClipIndex(0);
    setActivePlayerId(1);
    setProgress(0);
    setVideoOpacity(1);
    setCurrentAbsoluteTime(selectedClips.length > 0 ? selectedClips[0].start_pts_timestamp : 0);
    switchingRef.current = false;

    // Reset audio gain
    if (gainNode1Ref.current) gainNode1Ref.current.gain.value = 1.0;
    if (gainNode2Ref.current) gainNode2Ref.current.gain.value = 1.0;

    // Seek to start of first clip
    if (selectedClips.length > 0 && isHlsReady) {
      setTimeout(() => {
        preloadClip(1, 0);
        if (selectedClips.length > 1) {
          preloadClip(2, 1);
        }
      }, 50);
    }
  };

  const currentClipLabel = selectedClips[currentClipIndex]
    ? getFirstNWords(selectedClips[currentClipIndex].clip_heading, 3)
    : '';

  return (
    <div className="flex-1 bg-neutral-900 p-6 flex flex-col">
      <h3 className="text-xs font-bold text-neutral-400 uppercase mb-3">Clip Composition Preview</h3>

      <div className="flex-1 flex items-center justify-center">
        <div className="w-full max-w-2xl">
          <div className="relative aspect-video bg-black rounded-lg overflow-hidden shadow-2xl border border-neutral-800">
            {/* Player 1 */}
            <video
              ref={videoRef1}
              className={`absolute inset-0 w-full h-full object-contain ${
                activePlayerId === 1 ? 'z-10' : 'opacity-0 z-0'
              }`}
              style={{
                opacity: activePlayerId === 1 ? videoOpacity : 0,
              }}
              muted={activePlayerId !== 1}
              playsInline
              preload="auto"
            />

            {/* Player 2 */}
            <video
              ref={videoRef2}
              className={`absolute inset-0 w-full h-full object-contain ${
                activePlayerId === 2 ? 'z-10' : 'opacity-0 z-0'
              }`}
              style={{
                opacity: activePlayerId === 2 ? videoOpacity : 0,
              }}
              muted={activePlayerId !== 2}
              playsInline
              preload="auto"
            />

            {/* Loading Overlay */}
            {!isHlsReady && (
              <div className="absolute inset-0 bg-black flex items-center justify-center z-20">
                <div className="flex flex-col items-center gap-4">
                  <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
                  <p className="text-white text-sm">Loading video...</p>
                </div>
              </div>
            )}

            {/* Play/Pause Overlay */}
            {isHlsReady && (
              <div className="absolute inset-0 flex items-center justify-center z-20 group">
                {!isPlaying ? (
                  <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                    <button
                      onClick={togglePlay}
                      className="w-20 h-20 rounded-full bg-white hover:bg-blue-50 flex items-center justify-center transition-all hover:scale-110 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                      disabled={selectedClips.length === 0}
                    >
                      <Play size={40} className="text-black ml-2" fill="currentColor" />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={togglePlay}
                    className="w-16 h-16 rounded-full bg-white/90 hover:bg-white flex items-center justify-center transition-all hover:scale-110 shadow-lg opacity-0 group-hover:opacity-100"
                  >
                    <Pause size={32} className="text-black" fill="currentColor" />
                  </button>
                )}
              </div>
            )}

            {/* Current Clip Indicator */}
            {currentClipLabel && isHlsReady && (
              <div className="absolute top-4 left-4 z-20">
                <div className="bg-black/70 px-3 py-2 rounded backdrop-blur-sm">
                  <p className="text-white text-sm font-semibold">{currentClipLabel}</p>
                  {isPlaying && (
                    <div className="mt-1 h-1 bg-neutral-600 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-500 transition-all duration-200"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* PTS Timestamp Overlay (Bottom Left) */}
            {isHlsReady && (
              <div className="absolute bottom-4 left-4 z-20">
                <p className="text-sm text-white font-mono bg-black/70 px-3 py-1.5 rounded backdrop-blur-sm">
                  PTS: {formatTimestampHMS(currentAbsoluteTime)}
                </p>
              </div>
            )}
          </div>

          {/* Composition Timeline */}
          {selectedClips.length > 0 && isHlsReady && (
            <div className="mt-4">
              <CompositionTimeline
                clips={selectedClips}
                currentClipIndex={currentClipIndex}
                currentTime={currentAbsoluteTime}
                onSeek={handleSeek}
              />
            </div>
          )}

          {/* Playback Controls */}
          <div className="mt-6 flex items-center justify-center gap-4">
            <button
              onClick={resetComposition}
              disabled={!isHlsReady || selectedClips.length === 0}
              className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded font-medium transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              title="Reset to start"
            >
              <RotateCcw size={18} />
              Reset
            </button>

            <button
              onClick={togglePlay}
              disabled={!isHlsReady || selectedClips.length === 0}
              className="px-6 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded font-medium transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isPlaying ? (
                <>
                  <Pause size={18} />
                  Pause
                </>
              ) : (
                <>
                  <Play size={18} />
                  Play
                </>
              )}
            </button>
          </div>

          {/* Composition Info */}
          <div className="mt-4 text-center space-y-2">
            <p className="text-sm text-neutral-400">
              {selectedClips.length} clip{selectedClips.length !== 1 ? 's' : ''} selected for composition
            </p>
            {selectedClips.length > 0 && (
              <p className="text-xs text-neutral-500">
                Clip {currentClipIndex + 1} of {selectedClips.length}
              </p>
            )}

            {/* Fade Toggle */}
            <div className="flex items-center justify-center gap-2 pt-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fadeEnabled}
                  onChange={(e) => setFadeEnabled(e.target.checked)}
                  className="w-4 h-4 rounded border-neutral-600 bg-neutral-800 text-blue-600 focus:ring-2 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                />
                <span className="text-xs text-neutral-400">Enable Fade Effects</span>
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CompositionPreviewPanel;
