# Video Clip Editor

## Overview
Build a UI for editing video clips and selecting clips for a final composition. The image `edit_view.png` shows the target UI layout with three main panels:
1. **Clip View Panel** - Shows available clips
2. **Clip Edit Panel** - Edit selected clip with trim/expand controls
3. **Clip Composition Preview** - Preview seamless playback of selected clips

## Data Model

### Input Data
The application receives a single input object with the following structure:

```json
{
  "input_url": "https://example.com/video.m3u8",
  "clip_timestamps": [
    {
      "clip_heading": "Clip 1 heading",
      "start_pts_timestamp": 55.2,
      "end_pts_timestamp": 80,
      "selectedForComposition": true
    }
  ]
}
```

**Field Definitions:**
- `input_url`: M3U8 HLS video source URL
- `clip_timestamps`: Array of clip objects where each clip has:
  - `clip_heading`: Display label for the clip
  - `start_pts_timestamp`: Start timestamp in seconds (decimal)
  - `end_pts_timestamp`: End timestamp in seconds (decimal)
  - `selectedForComposition`: Boolean flag for composition selection (default can be set, user can override)

**Internal Representation:**
- Clips are indexed 0 to N-1 internally for ID reference
- All timestamp edits modify the `start_pts_timestamp` and `end_pts_timestamp` values in-place

### Data Management
- Clips are edited **in-place** (updates modify the original clip data)
- Same clip **cannot** be added to composition multiple times
- No separate data structure needed - use `selectedForComposition` flag to manage composition
- Clips in composition are **ordered by start timestamps** for sequential playback

## UI Panels

### 1. Clip View Panel
- Displays all available clips in a horizontal scrollable list
- **Clip Display**: Each clip shows:
  - First frame of the clip as thumbnail
  - First 3 words of `clip_heading` overlaid on the thumbnail
  - Checkbox for composition selection
- **Visual States**:
  - Selected clip (for editing): Highlighted with visual border
  - Hover state: Subtle highlight/scale effect on hover
  - Checkbox checked: Visual indicator for composition selection
- **Checkbox Behavior**: Toggles `selectedForComposition` flag
- **Click Behavior**: Selects clip for editing in the Clip Edit Panel
- **Default Selection**: First clip (Clip-0) is selected by default on app load

### 2. Clip Edit Panel
- Shows the currently selected clip for editing
- **Initial Display**: Shows first frame of selected clip
- **Video Player**: Full playback controls (play/pause, seek to start, seek to end) restricted to the selected clip only
- **Frame Navigation**: Clicking adjustment buttons navigates to the last frame of the clip
- **Timeline**: Visual timeline below the video player showing clip span and edit limits (see [Timeline Feature](#timeline-feature) below)
- **Edit Workflow**: Implements draft/commit mechanism for safe, non-destructive editing (see [Undo and Commit Mechanism](#undo-and-commit-mechanism) below)

#### Playback Controls
Positioned as overlay buttons on the video player:
- **Seek to Start** (`<|`): Jumps to the start of the clip
- **Play/Pause**: Toggle playback within the clip boundaries
  - Playback automatically **stops** (does not loop) when reaching the end of the clip
  - User must click play again to restart from the beginning
- **Seek to End** (`|>`): Jumps to the last frame of the clip (just before end timestamp)

#### Timeline Feature
A visual timeline is displayed below the video player (see mockup: `./docs/clip_edit_panel_1.png`):

**Timeline Components:**
- **Gray Background**: Represents the edit limit range
  - Start limit: clip start - 30 seconds (clamped to video start)
  - End limit: clip end + 30 seconds (clamped to video end)
  - This defines the maximum range the clip can be expanded to
- **Blue Foreground**: Represents the current clip span
  - Corresponds to the range from `start_pts_timestamp` to `end_pts_timestamp`
  - Dynamically updates as user adjusts clip boundaries
- **White Indicator**: Shows current playback position within the timeline
- **Time Labels**: Display the edit limit range and current clip boundaries

**Timeline Interaction:**
- **Click to Seek**: Users can click anywhere within the blue portion to seek to that position
- Clicking outside the blue portion (in the gray area) has no effect
- Timeline updates in real-time as edit controls modify clip boundaries

**Visual Feedback:**
- Blue portion expands/contracts as start/end timestamps are adjusted
- Hover effect on the blue portion indicates it's seekable
- Current time indicator moves during playback

#### Edit Controls
Control buttons are positioned **below the timeline in a single row** with two groups:

**Left Group (Start Time Adjustment):**
- `-5`: Decrease start time by 5 seconds
- `-1`: Decrease start time by 1 second
- `+1`: Increase start time by 1 second
- `+5`: Increase start time by 5 seconds
- `<-`: Decrease start time by 1 frame (disabled until frame rate detected)
- `->`: Increase start time by 1 frame (disabled until frame rate detected)

**Right Group (End Time Adjustment):**
- `-5`: Decrease end time by 5 seconds
- `-1`: Decrease end time by 1 second
- `+1`: Increase end time by 1 second
- `+5`: Increase end time by 5 seconds
- `<-`: Decrease end time by 1 frame (disabled until frame rate detected)
- `->`: Increase end time by 1 frame (disabled until frame rate detected)

**Navigation Behavior:**
- All adjustment buttons automatically seek to the **last frame** (end) of the clip after making the adjustment
- This allows immediate visual verification of the clip's end point

**Visual States**:
- Hover effect on all buttons
- Disabled state for frame-level controls until frame rate is auto-detected
- Active/pressed state for button feedback

#### Undo and Commit Mechanism
The clip edit panel implements a draft/commit workflow for safe, non-destructive editing:

**Draft State Editing:**
- All edits are made to a **draft state** (working copy) that is not immediately applied
- User can make multiple adjustments and see changes in real-time
- Draft changes are visible in the video player, timeline, and clip info overlay
- Changes do NOT affect the composition until explicitly committed

**Visual Indicators:**
- **Yellow asterisk (*)** appears next to clip timestamps when there are uncommitted changes
- Timestamp display shows current draft values
- Timeline reflects draft clip boundaries

**Commit and Undo Controls:**
Buttons appear **below the edit control buttons** when there are uncommitted changes:
- **Positioning**: Directly below the Start Time and End Time control button groups
  - Minimizes mouse movement for users making edits
  - Natural workflow: adjust boundaries → commit or undo
  - Buttons are contextually positioned near the editing controls
- **Undo Changes** (gray button): Discards all edits and reverts to original clip state
  - Resets draft boundaries to original values
  - Seeks video back to original start position
  - Clears uncommitted changes indicator
  - Shows info toast notification
- **Commit Changes** (blue button): Applies draft changes to actual clip data
  - Updates clip boundaries in the data model
  - Makes changes available to composition preview
  - Clears uncommitted changes indicator
  - Shows success toast notification

**Workflow Benefits:**
- **Non-destructive**: Experiment with clip boundaries without risk
- **Safe exploration**: Try different trim points before committing
- **Easy recovery**: Undo all changes with a single click
- **Clear state**: Visual indicators show when changes are uncommitted
- **Composition isolation**: Uncommitted changes don't affect composition playback
- **Ergonomic design**: Commit/Undo buttons positioned for minimal mouse movement

**Clip Switching Behavior:**
- Switching to a different clip automatically discards uncommitted changes
- Each clip maintains its own independent edit state
- No prompts or confirmations (clean slate for each clip)

**Technical Implementation:**
- Original clip boundaries stored when editing begins
- Draft boundaries updated by adjustment controls
- All playback, seeking, and timeline operations use draft values
- Commit applies draft values via `onClipUpdate` callback
- Undo reverts to stored original values

#### Edit Constraints
- Clips **cannot** be expanded beyond original source boundaries (auto-detected from source URL)
- Minimum clip duration: **2 seconds**
- Start time must be less than end time
- All edits update the clip data structure in-place

#### Visual Feedback
- When edits violate constraints:
  - Show **toast notification** with error message
  - Automatically clip/clamp the timestamp to valid boundaries
  - Do not allow invalid state to persist
- Toast notifications should:
  - Auto-dismiss after 3-4 seconds
  - Show at top-right or top-center of viewport
  - Display clear, concise error messages

### 3. Clip Composition Preview Panel
- **Video Element**: The "Composition" label in mockup represents a video player element for seamless playback
- Plays only clips with `selectedForComposition: true`
- **Playback Order**: Sequential based on clip start timestamps
- **Playback Behavior**:
  - On-demand playback (user initiates with play button)
  - Does NOT auto-play or loop continuously
  - Shows play/pause controls (both overlay and button controls)
  - **On Edit**: Resets to black screen with play icon when any clip is edited
  - **Fade Effects**: Smooth fade-in/fade-out transitions (see [Fade Effects](#fade-effects) below)
- **Current Clip Indicator**: Display first 3 words of `clip_heading` showing which clip is currently playing
- **Seamless Playback**: Implement using double-buffered approach from `../seamless-hls-clip-player`
- **Composition Timeline**: Visual timeline showing all clips with seek functionality (see [Composition Timeline](#composition-timeline) and mockup: `./docs/composition_preview.png`)

#### Playback Controls
**Overlay Controls (on video player):**
- **Play Button**: Large play button overlay when composition is paused
  - Shows with dark semi-transparent background
  - Clicking initiates playback
  - Disabled when no clips are selected
- **Pause Button**: Appears on hover during playback
  - Hidden by default during playback for unobstructed viewing
  - Appears when hovering over the video player
  - Clicking pauses the composition

**Button Controls (below video player):**
- **Reset Button**: Resets composition to the beginning
  - Returns to first clip
  - Stops playback
  - Reloads both video buffers
- **Play/Pause Button**: Primary control for toggling playback
  - Shows "Play" icon when paused
  - Shows "Pause" icon when playing
  - Disabled when no clips are selected or video is loading

**Visual Feedback:**
- Progress bar within current clip indicator showing playback progress
- Clip counter: "Clip X of Y" showing current position in composition
- Total clip count displayed below controls
- Loading spinner while video initializes

#### Fade Effects
Professional fade-in and fade-out transitions are applied to both video and audio for smooth, cinematic playback:

**Fade Configuration:**
- **Fade Duration**: 0.5 seconds on each side of every clip
- **Fade-In**: First 0.5 seconds of each clip
  - Video opacity: 0 → 1
  - Audio volume: 0 → 1
- **Fade-Out**: Last 0.5 seconds of each clip
  - Video opacity: 1 → 0
  - Audio volume: 1 → 0

**Easing Function:**
- Uses **ease-in-out sine** easing for smooth, natural transitions
- Formula: `-(cos(π * t) - 1) / 2`
- Creates S-curve transition: starts slow → accelerates → slows down at end
- Avoids abrupt or mechanical feeling

**Technical Implementation:**
- **Video Fade**: Applied via dynamic opacity on active video element
- **Audio Fade**: Controlled using Web Audio API gain nodes
- **Synchronization**: Video and audio fades are perfectly synchronized
- **Real-time**: Calculated and applied during playback via `requestAnimationFrame`

**Edge Cases:**
- Clips shorter than 1.0 second (0.5s fade-in + 0.5s fade-out) skip fade effects
- Prevents over-fading of very short clips
- Full opacity/volume maintained for short clips

**Benefits:**
- Eliminates jarring cuts between clips
- Professional, polished appearance
- Smooth transitions enhance viewer experience
- Industry-standard fade timing and easing

#### Composition Timeline
A visual timeline is displayed below the video player showing the entire composition (see mockup: `./docs/composition_preview.png`):

**Timeline Visualization:**
- **Multi-colored segments**: Each clip displayed in a distinct color
  - Color palette: Pink, Blue, Yellow, Green, Purple, Orange, Teal, Red (cycles for more clips)
  - Colors help distinguish between clips visually
- **Proportional widths**: Each segment's width is proportional to its clip duration
  - Longer clips = wider segments
  - Shorter clips = narrower segments
  - Provides visual representation of composition structure
- **Current position indicator**: White vertical line showing current playback position
  - Moves smoothly across timeline during playback
  - Updates in real-time via `requestAnimationFrame`

**Timeline Interaction:**
- **Click-to-seek**: Click anywhere on the timeline to jump to that position
  - Automatically determines which clip was clicked
  - Calculates precise time within the clicked clip
  - Seamlessly switches video players if seeking to a different clip
- **Hover feedback**: Segments highlight on hover to indicate clickability
- **Tooltips**: Hovering over a segment shows clip number and duration

**Smart Player Switching:**
- **Cross-clip seeking**: When seeking to a different clip:
  - Switches to the opposite video player for smooth buffering
  - Preloads the next clip in the inactive player
  - Maintains seamless double-buffered architecture
- **Same-clip seeking**: When seeking within the current clip:
  - Uses the active player
  - No player switching needed
- **Playback resumption**: Optionally resumes playback after seeking if it was playing before

**Timeline Information:**
- **Time labels**: Display total duration in MM:SS format
- **Clip count**: Shows "N clips • X.Xs total" below timeline
- **Real-time updates**: Indicator position updates during playback

**Technical Implementation:**
- Calculates total composition duration across all clips
- Computes percentage-based positioning and widths for each segment
- Tracks current position across the entire composition
- Integrates with existing double-buffered player architecture

**User Benefits:**
- **Visual overview**: See entire composition structure at a glance
- **Precise navigation**: Jump to any point with a single click
- **Progress tracking**: Always know current position in composition
- **Smooth seeking**: No interruptions when navigating across clips

## Workflow

1. User sees all available clips in Clip View Panel
2. User clicks a clip to select it for editing
3. Clip Edit Panel shows first frame and playback controls
4. User can:
   - Play/pause the clip
   - Adjust start/end times using control buttons
   - Use checkbox to include/exclude from composition
5. User selects multiple clips via checkboxes for composition
6. User plays composition in Composition Preview Panel
7. Composition plays selected clips seamlessly in timestamp order, showing current clip ID

## Technical Implementation

### Framework & Libraries
- **React** with TypeScript
- **Tailwind CSS** for styling
- **HLS.js** for video playback
- **State Management**: Choose appropriate solution (useState/Context API/Zustand) based on component structure

### Metadata Detection
- **Frame Rate**: Auto-detect from input M3U8 URL metadata for frame-level adjustments
  - Frame-level control buttons (`->` and `<-`) are **disabled** until frame rate is successfully detected
  - Once detected, enable frame-level controls
- **Source Boundaries**: Auto-detect video duration from source URL to determine original clip boundaries
- **Implementation**: Use HLS.js events and video element metadata to extract these values
- **Loading State**: Show spinner/loading indicator while metadata is being detected

### Architecture
- Build as **standalone app** for testing
- Structure as **widgetized component** for easy reuse in other applications
- Modular component design with clear separation of concerns
- **Responsive Design**: Layout adapts to different screen sizes
  - Desktop: Three-panel horizontal layout as per mockup
  - Tablet: Adjusted panel sizes with maintained functionality
  - Mobile: Stacked vertical layout if needed

### Seamless Playback
- Use double-buffered player approach (reference: `../seamless-hls-clip-player/components/DoubleBufferedPlayer.tsx`)
- Two video elements for seamless clip transitions
- Preload next clip while current clip plays
- Smooth transitions between clips with no buffering gaps

### PTS Offset Correction
HLS streams often have non-zero start timestamps (Presentation Timestamps - PTS). The application must detect and correct for this offset to ensure accurate seeking and playback.

**The Problem:**
- Clip timestamps in the input data are **absolute PTS values** from the video stream (e.g., 2208.83 seconds)
- Video playback time starts at **0 seconds** and represents playback position
- Direct seeking using PTS values will fail or seek to incorrect positions
- Example: A stream starting at PTS 69.069 seconds means:
  - First frame PTS: 69.069s
  - Video playback time: 0s
  - To seek to PTS 2208.83s, must seek video to: 2208.83 - 69.069 = 2139.761s

**Detection Approach:**
- Use HLS.js `INIT_PTS_FOUND` event (authoritative source for PTS offset)
- Event provides:
  - `initPTS`: Raw PTS value in timescale units (e.g., 6216210)
  - `timescale`: Conversion factor, typically 90000 for MPEG-TS
  - Offset in seconds: `initPTS / timescale` (e.g., 6216210 / 90000 = 69.069)
- Fallback: Use `LEVEL_LOADED` event and `fragment.start` if INIT_PTS_FOUND doesn't fire
- **Critical**: Register event handlers BEFORE calling `loadSource()` and `attachMedia()`

**Conversion Functions:**
```typescript
// Convert absolute PTS to video playback time
const ptsToVideoTime = (pts: number): number => {
  return videoStartOffset !== null ? pts - videoStartOffset : pts;
};

// Convert video playback time to absolute PTS
const videoTimeToPts = (videoTime: number): number => {
  return videoStartOffset !== null ? videoTime + videoStartOffset : videoTime;
};
```

**Implementation Strategy:**
- **Internal State**: Use PTS values for all clip boundaries (draftStart, draftEnd, currentTime)
- **Video Seeking**: Convert PTS to video playback time before seeking: `video.currentTime = ptsToVideoTime(pts)`
- **Timeline Display**:
  - Timeline component receives PTS values for display labels
  - Converts PTS to video duration: `videoDuration + videoStartOffset` for proper range calculation
  - User sees original PTS timestamps in UI
- **Thumbnail Generation**: Convert PTS to video playback time before seeking for thumbnail capture
- **Composition Preview**: Apply same PTS conversion for multi-clip playback

**Component-Specific Handling:**
- **ClipEditPanel**:
  - Detects PTS offset on mount
  - Converts PTS to video time for all seeking operations
  - Timeline shows PTS values but calculates positions using PTS-adjusted duration
  - Displays current frame PTS in hh:mm:ss.sss format (bottom left overlay)
  - **No looping**: Stops playback when reaching end of clip instead of looping to start
- **CompositionPreviewPanel**:
  - Detects PTS offset for both video players
  - Converts PTS to video time for clip transitions
  - Timeline works with PTS values throughout
- **ClipViewPanel** (Thumbnails):
  - Each thumbnail detects PTS offset independently
  - Converts clip start PTS to video time for thumbnail capture

**PTS Timestamp Display:**
- **Format**: `hh:mm:ss.sss` (e.g., `00:36:48.830`)
- **Location**: Bottom left overlay on video player
- **Purpose**: Shows exact PTS timestamp of current frame for precise reference
- **Updates**: Real-time during playback via timeupdate event
- **Implementation**: New `formatTimestampHMS()` utility function

**Event Registration Order:**
```typescript
// CORRECT: Register handlers BEFORE loading
hls.on(Hls.Events.INIT_PTS_FOUND, handler);
hls.on(Hls.Events.LEVEL_LOADED, fallbackHandler);
hls.loadSource(videoUrl);
hls.attachMedia(video);

// WRONG: Events may fire before handlers are registered
hls.loadSource(videoUrl);
hls.attachMedia(video);
hls.on(Hls.Events.INIT_PTS_FOUND, handler); // Too late!
```

**Edge Cases:**
- Native HLS playback (Safari): Browser handles PTS offset automatically
- No offset detected: Fallback to using raw timestamps
- Multiple players: Each player independently detects offset (should be same value)

### Data Source
- **Phase 1**: Hardcoded pre-configured data for initial implementation
  - Example input structure (see Data Model section for complete format):
  ```json
  {
    "input_url": "https://recorder-cf.dev.eka.amagi.tv/amg76989/recordings/2c79e9f1-fe51-4cb8-bc11-9934d5badd95/playlists/med-audio.m3u8",
    "clip_timestamps": [
      {
        "clip_heading": "Clip 1 heading",
        "start_pts_timestamp": 55.2,
        "end_pts_timestamp": 80,
        "selectedForComposition": true
      },
      {
        "clip_heading": "Clip 2 heading",
        "start_pts_timestamp": 88.5,
        "end_pts_timestamp": 120.8,
        "selectedForComposition": false
      },
      {
        "clip_heading": "Clip 3 heading",
        "start_pts_timestamp": 180.8,
        "end_pts_timestamp": 230.2,
        "selectedForComposition": true
      }
    ]
  }
  ```
- **Phase 2** (Future): Form input for m3u8 URL and clip timestamps
- **Phase 3** (Future): "Commit" button to call backend API and persist changes

### Display Formats
- **Timestamps**: Display using decimal seconds format (e.g., "10.5s - 20.3s")
- **Clip Labels**: Display first 3 words of `clip_heading` field
  - Example: "Clip 1 heading" → "Clip 1 heading"
  - Example: "This is a long clip description" → "This is a"
- **Current Clip Indicator**: Display first 3 words of `clip_heading` during composition playback

### UI Styling
- **Color Scheme**: Use appropriate Tailwind colors for professional appearance
  - Primary action buttons: Blue/indigo tones
  - Selected state: Border with accent color (e.g., blue-500)
  - Hover states: Subtle opacity/scale changes
  - Background: Neutral/dark tones for video editing context
- **Loading States**:
  - Spinner indicator while video metadata loads
  - Skeleton/placeholder for clip thumbnails during generation
- **Notifications**:
  - Toast notifications for error/success messages
  - Auto-dismiss after 3-4 seconds
  - Positioned at top-right or top-center

## Validation & Edge Cases

### Validation Rules
- Start time < End time
- Minimum clip duration: 2 seconds
- Clips cannot extend beyond source video boundaries
- Clips in composition must be **sequential** (no overlapping timestamps)

### Error Handling
- **Empty Composition**: Show popup warning if no clips selected for composition
- **Invalid Edits**: Prevent edits that violate constraints
- **M3U8 Load Failure**: Show error message if video source fails to load

## Future Enhancements (Out of Scope for Initial Implementation)
- Commit button to save changes via backend API
- Dynamic m3u8 URL and clip data input
- Return to parent page after commit
- Clip reordering in composition (drag-and-drop)
- Timeline view with visual clip representation
- Undo/redo functionality