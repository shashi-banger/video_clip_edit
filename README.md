# Video Clip Editor

A React-based video clip editor and composition previewer with seamless HLS playback.

## Features

- **Clip View Panel**: Browse and select clips with thumbnail previews
- **Clip Edit Panel**: Edit clip boundaries with frame-level precision
  - Adjust start/end times by ±5s, ±1s, or ±1 frame
  - Real-time video preview with playback controls
  - Automatic constraint validation (min 2s duration, source boundaries)
- **Composition Preview Panel**: Seamless playback of selected clips
  - Double-buffered video player for gap-free transitions
  - Shows current clip indicator during playback
  - Auto-reset on clip edits

## Tech Stack

- React 18 with TypeScript
- Tailwind CSS for styling
- HLS.js for video playback
- Vite for build tooling
- Lucide React for icons

## Getting Started

### Prerequisites

- Node.js (v16 or higher)
- npm or yarn

### Installation

```bash
npm install
```

### Development

Start the development server:

```bash
npm run dev
```

The application will be available at `http://localhost:5173`

### Build

Build for production:

```bash
npm run build
```

Preview production build:

```bash
npm run preview
```

## Usage

1. **Select a Clip**: Click on a clip thumbnail in the Clip View Panel at the bottom
2. **Edit Clip Boundaries**: Use the control buttons below the video player to adjust start/end times
   - `-5` / `+5`: Adjust by 5 seconds
   - `-1` / `+1`: Adjust by 1 second
   - Arrow buttons: Adjust by 1 frame (enabled once frame rate is detected)
3. **Select for Composition**: Check the checkbox on clip thumbnails to include them in the composition
4. **Preview Composition**: Click play in the Composition Preview Panel to watch selected clips seamlessly

## Features in Detail

### Frame-Level Editing
- Frame-level control buttons are disabled until video frame rate is auto-detected
- Default frame rate: 30fps
- Adjustments automatically clamp to valid boundaries

### Validation
- Minimum clip duration: 2 seconds
- Clips cannot extend beyond source video boundaries
- Toast notifications for constraint violations

### Seamless Playback
- Uses double-buffered player approach for smooth clip transitions
- Preloads next clip while current clip plays
- Zero buffering gaps between clips

## Project Structure

```
src/
├── components/
│   ├── ClipViewPanel.tsx          # Bottom panel with clip thumbnails
│   ├── ClipEditPanel.tsx          # Left panel for editing selected clip
│   ├── CompositionPreviewPanel.tsx # Right panel for composition preview
│   └── Toast.tsx                  # Toast notification component
├── types.ts                       # TypeScript type definitions
├── data.ts                        # Sample hardcoded data
├── utils.ts                       # Utility functions
├── App.tsx                        # Main application component
├── main.tsx                       # Entry point
└── index.css                      # Global styles with Tailwind
```

## Customization

To use your own video source, update `src/data.ts`:

```typescript
export const SAMPLE_DATA: VideoEditorInput = {
  input_url: "your-m3u8-url-here",
  clip_timestamps: [
    {
      clip_heading: "Your Clip Name",
      start_pts_timestamp: 10.5,
      end_pts_timestamp: 30.2,
      selectedForComposition: true
    }
    // Add more clips...
  ]
};
```

## Widget Integration

The editor is designed to be easily integrated as a widget in other applications:

1. Import the main App component
2. Pass video data as props (future enhancement)
3. Listen for clip update callbacks (future enhancement)

## Future Enhancements

- Commit button to save changes via backend API
- Dynamic video URL and clip data input
- Drag-and-drop clip reordering
- Timeline view with visual representation
- Undo/redo functionality
- Export composition as new video

## License

MIT
