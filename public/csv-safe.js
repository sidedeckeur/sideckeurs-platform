// Shared protection for spreadsheet CSV exports.
export function csvCell(value) {
  let text = String(value ?? '');

  if (/^[\s\uFEFF]*[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/u.test(text)) {
    text = "'" + text;
  }

  return '"' + text.replaceAll('"', '""') + '"';
}
