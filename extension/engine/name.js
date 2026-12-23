const words = (text) => new Set(text.split(' '));
const RUNNABLE = words('exe scr com pif cpl msi bat cmd ps1 vbs vbe js jse wsf hta lnk jar');
const DOCUMENT = words(
  'jpg jpeg jpe jfif png gif webp bmp tif tiff heic heif avif svg mp4 mov avi mkv webm mp3 wav m4a flac ogg ' +
    'pdf doc docx xls xlsx ppt pptx odt ods odp rtf txt csv',
);
// Characters that change text direction. "photo\u202Egpj.exe" is shown as "photoexe.jpg".
const DIRECTION = /[\u202a-\u202e\u2066-\u2069]/g;

// Windows ignores spaces and dots at the end of a name.
const clean = (name) => name.replace(DIRECTION, '').replace(/[\s.]+$/, '');

export const extension = (name) => /\.([^.]+)$/.exec(clean(name))?.[1].toLowerCase() ?? '';
export const isRunnable = (name) => RUNNABLE.has(extension(name));
export const isDocument = (name) => DOCUMENT.has(extension(name));

export function checkName(name, add) {
  const runnable = isRunnable(name);
  if (name.search(DIRECTION) !== -1) {
    // Copying a name from Windows can add these too. They only matter if the file can run.
    if (runnable) add('name-direction', 'dangerous');
    else add('name-direction-harmless', 'note');
  }
  if (!runnable) return;
  const shown = clean(name);
  if (/\s{3,}\.[^.]+$/.test(shown)) add('name-spaces', 'dangerous');
  // Browsers rename repeated downloads to "invoice.pdf (1).exe".
  const before = shown.replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$/, '');
  if (isDocument(before)) add('name-double', 'dangerous');
}
