// Any video/photo dropped into src/assets/home is picked up automatically. A small `name.web.mp4`
// copy (the only kind committed, so the live site has it) replaces its large original `name.mp4`.
const FILES = import.meta.glob('../assets/home/*.{mp4,webm,mov,MP4,MOV,jpg,jpeg,png,webp,avif,JPG,JPEG,PNG}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const hasWebCopy = (path: string) => !/\.web\.[^.]+$/.test(path) && `${path.replace(/\.[^.]+$/, '')}.web.mp4` in FILES;

export const HOME_MEDIA = Object.entries(FILES)
  .filter(([path]) => !hasWebCopy(path))
  .map(([path, url]) => ({ url, video: /\.(mp4|webm|mov)$/i.test(path) }));
