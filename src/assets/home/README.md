# Home page media

Drop ski / snowboard **videos** (`.mp4`, `.webm`, `.mov`) or **photos** (`.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`)
into this folder. The home page picks one at random on every visit and plays it faded in the background.

Tips:
- Short muted loops (10–30 s, 1080p, a few MB) work best.
- Files here are git-ignored so large videos don't end up in the repo, except `*.web.mp4`.
- For the live site, make a small copy next to the original (it then replaces it):
  `ffmpeg -i NAME.mp4 -an -vf "scale=1280:-2,fps=30" -c:v libx264 -preset slow -crf 30 -maxrate 1400k -bufsize 2800k -pix_fmt yuv420p -movflags +faststart NAME.web.mp4`
- Restart `npm run dev` if a newly added file doesn't show up.
