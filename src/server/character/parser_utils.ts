/**
 * Parser utility functions for character sheet processing
 */

/**
 * Gets the first number from a line
 * @param line - The line to search
 * @returns The first number found or null
 */
export function GetFirstNumberFromALine(line: string): number | null {
  const regex = /-?\d+/;
  const match = line.match(regex);
  if (match) {
    return Number(match[0]);
  }
  return null;
}

/**
 * Gets part of a line until a specific token
 * @param line - The input line
 * @param token - The token to stop at
 * @returns The substring before the token
 */
export function GetPartOfTheLineUntilToken(line: string, token: string): string {
  if (line.includes(token)) {
    return line.substring(0, line.indexOf(token));
  }
  return line;
}

/**
 * Gets content within parentheses from a line
 * @param line - The input line
 * @returns The content within parentheses or null
 */
export function GetParenthesesContent(line: string): string | null {
  if (line.includes('(') && line.includes(')')) {
    return line.substring(line.indexOf('(') + 1, line.indexOf(')')).trim();
  }
  return null;
}

/**
 * Gets the first line that contains one of the specified tokens
 * @param lines - Array of text lines
 * @param tokens - Array of tokens to search for
 * @returns The first matching line or undefined
 */
export function GetLineThatContainsOneOfTheseTokens(lines: string[], tokens: readonly string[]): string | undefined {
  return lines.find(line => tokens.some(token => line.includes(token)));
}

/**
 * Sanitizes and validates a database URL string.
 * Strips trailing slashes, ensures https:// prefix, and returns null if empty.
 */
export function sanitizeDbLink(rawLink?: string | null): string | null {
  if (!rawLink || typeof rawLink !== 'string') {
    return null;
  }
  let trimmed = rawLink.trim();
  if (trimmed === '') {
    return null;
  }
  // Strip trailing slashes
  trimmed = trimmed.replace(/\/+$/, '');

  // Ensure protocol is present
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  return trimmed;
}

/**
 * Normalizes curly quotes and apostrophes to standard straight quotes.
 */
export function normalizeQuotes(str: string): string {
  return str.replace(/[\u2018\u2019]/g, '\'').replace(/[\u201C\u201D]/g, '"');
}

/**
 * Non-standard line break characters that can appear in Google Docs or pasted text:
 * - \u000b (Vertical Tab — Google Docs Shift+Enter in Docs REST API)
 * - \r     (Carriage Return — DocumentApp's representation of Shift+Enter, or literal CR)
 * - \u000c (Form Feed)
 * - \u0085 (NEL — Next Line)
 * - \u2028 (Unicode Line Separator)
 * - \u2029 (Unicode Paragraph Separator)
 */
export const NON_STANDARD_LINE_BREAKS: readonly string[] = [
  String.fromCharCode(0x0b),
  '\r',
  String.fromCharCode(0x0c),
  '\u0085',
  '\u2028',
  '\u2029'
];

const LINE_BREAK_SPLIT_REGEX = new RegExp(`[\\n${NON_STANDARD_LINE_BREAKS.join('')}]+`);

/**
 * Returns true if `text` contains any non-standard line break (soft return, CR, FF, NEL, LS, PS).
 */
export function hasNonStandardLineBreak(text: string): boolean {
  return NON_STANDARD_LINE_BREAKS.some(ch => text.includes(ch));
}

/**
 * Splits `text` on standard newlines (\n) as well as all non-standard Unicode line breaks.
 */
export function splitLines(text: string): string[] {
  return text.split(LINE_BREAK_SPLIT_REGEX);
}
