// Turns a path from Chrome's download list into a file: address, on Windows, Mac and Linux.
export function fileUrl(path) {
  const windows = /^(?:[a-z]:)?\\/i.test(path);
  const parts = (windows ? path.replaceAll('\\', '/') : path).split('/');
  const drive = /^[a-z]:$/i.test(parts[0]) ? `/${parts.shift()}/` : '';
  const rest = parts.map(encodeURIComponent).join('/');
  return rest.startsWith('//') ? `file:${rest}` : `file://${drive}${rest}`;
}

export const fileName = (path) => path.split(/^(?:[a-z]:)?\\/i.test(path) ? /[\\/]/ : '/').at(-1);
