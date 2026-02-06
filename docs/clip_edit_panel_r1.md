
## Adding time line and seek feature

1. Check the image ./docs/clip_edit_panel_1.png
2. Add the timeline feature below the video as show.
3. The blue portion in the timelines is the span of the clip
4. THe gray potion is the edit limit. 
5. The gray start corresponds to the start time of the clip minus 30 seconds and the gray end corresponds to the end time of the clip plus 30 seconds.
6. This is the limit of the edit. If it goes beyond the original video boundaries then clip appropriately.
7. All seek to any offset in the clip span that is within the blue potion only
8. As the user hits the various edit control buttons (-5, -1, +1, +5, chevrons) expand or contract the blue portion of the timeline.
9. In the clip play apart of play pause buttons add seek start of clip(<|) and seek end of clip(|>) options.