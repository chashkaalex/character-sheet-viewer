export type RollProvider = 'rolz-room' | 'rolz-api' | 'local';

export interface RollRequest {
  /** Raw roll command (e.g. "#d20+11 #Unarmed Attack" or "Unarmed Attack: [d20+11] | Unarmed Flurry Attack: [d20+11]") */
  text: string;
  /** Optional Rolz room ID. When omitted/blank, roomless Rolz API is used. */
  room?: string | null;
  /** Character display name for Rolz room posts. */
  from?: string;
}

export interface RollResultItem {
  type: 'dicemsg';
  input: string;
  result: number;
  details: string;
  pre?: string;
  post?: string;
  comment?: string;
}

export interface RollResponse {
  provider: RollProvider;
  usedFallback: boolean;
  message: {
    content: {
      items: RollResultItem[];
    };
  };
}

export interface IRollService {
  readonly name: RollProvider;
  roll(request: RollRequest): RollResponse | null;
}

export interface RollHttpTransport {
  post(url: string, payload: Record<string, string>): { statusCode: number; body: string } | null;
  get(url: string): { statusCode: number; body: string } | null;
}

export interface RollSegment {
  pre: string;
  formula: string;
  post: string;
}

/**
 * Converts a '#d20+5 #Label' command into Rolz inline format 'Label [d20+5]'.
 * Multi-bracket strings (e.g. 'Attack 1: [d20+11] | Attack 2: [d20+6]') pass through cleanly.
 */
export function formatRollTextForRolzApi(text: string): string {
  const raw = (text || '').trim();
  if (!raw.startsWith('#')) {
    return raw;
  }
  if (raw.includes('[') && raw.includes(']')) {
    return raw.replace(/^#\s*/, '');
  }
  const parts = raw.split(/\s+/).map(p => p.trim()).filter(Boolean);
  if (parts.length === 0) return raw;
  const diceExpr = parts[0].substring(1);
  const labelParts = parts.slice(1).map(p => (p.startsWith('#') ? p.substring(1) : p));
  const label = labelParts.join(' ');
  return label ? `${label} [${diceExpr}]` : `[${diceExpr}]`;
}

/**
 * Parses a single or multi-bracket roll string into discrete formula segments
 * preserving prefix/suffix labels for roomless API and local evaluation.
 */
export function parseRollSegments(text: string): RollSegment[] {
  const inlineText = formatRollTextForRolzApi(text);
  const segments: RollSegment[] = [];
  const regex = /\[([^\]]+)\]/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(inlineText)) !== null) {
    const pre = inlineText.slice(lastIdx, match.index);
    const formula = match[1].trim();
    segments.push({ pre, formula, post: '' });
    lastIdx = regex.lastIndex;
  }

  if (segments.length > 0 && lastIdx < inlineText.length) {
    segments[segments.length - 1].post = inlineText.slice(lastIdx);
  }

  // If no brackets were present, treat the whole string as a raw dice formula
  if (segments.length === 0 && inlineText) {
    segments.push({ pre: '', formula: inlineText, post: '' });
  }

  return segments;
}

/**
 * Normalizes Rolz roomless API details "[ 14 +11 ]" -> "(14 +11)" so client natural-d20
 * parsers work identically across rolz-room, rolz-api, and local providers.
 */
export function normalizeRolzDetails(details?: string | null): string {
  const raw = (details || '').trim();
  if (!raw) return '';
  if (raw.startsWith('[') && raw.endsWith(']')) {
    return `(${raw.slice(1, -1).trim()})`;
  }
  if (raw.startsWith('(') && raw.endsWith(')')) {
    return raw;
  }
  return `(${raw})`;
}

/**
 * Pure TypeScript local dice roller (fallback when Rolz is unavailable, or for offline/unit testing).
 * Supports expressions like "d20+11", "1d8+6", "2d6-1", "1d20", "3d6+2d4+5", and flat integers.
 */
export class LocalRollService implements IRollService {
  public readonly name: RollProvider = 'local';
  private rng: () => number;

  constructor(rng: () => number = () => Math.random()) {
    this.rng = rng;
  }

  public evaluateFormula(formula: string): { result: number; details: string } {
    const cleaned = (formula || '').replace(/\s+/g, '');
    if (!cleaned) {
      return { result: 0, details: '(0)' };
    }

    const tokenRegex = /([+-]?)(?:(\d*)d(\d+)|(\d+))/gi;
    let total = 0;
    const detailParts: string[] = [];
    let matchedAny = false;
    let match: RegExpExecArray | null;

    while ((match = tokenRegex.exec(cleaned)) !== null) {
      if (match[0] === '') break;
      matchedAny = true;
      const signStr = match[1] || '+';
      const sign = signStr === '-' ? -1 : 1;

      if (match[3] !== undefined) {
        // Dice term: XdY
        const count = match[2] ? parseInt(match[2], 10) : 1;
        const sides = Math.max(1, parseInt(match[3], 10));
        const rolls: number[] = [];
        for (let i = 0; i < count; i++) {
          const r = Math.floor(this.rng() * sides) + 1;
          rolls.push(r);
          total += sign * r;
        }
        const rollsStr = rolls.join(' + ');
        if (detailParts.length === 0) {
          detailParts.push(sign < 0 ? `-${rollsStr}` : rollsStr);
        } else {
          detailParts.push(`${sign < 0 ? '-' : '+'}${rollsStr}`);
        }
      } else if (match[4] !== undefined) {
        // Flat modifier term
        const val = parseInt(match[4], 10);
        total += sign * val;
        if (detailParts.length === 0) {
          detailParts.push(sign < 0 ? `-${val}` : `${val}`);
        } else {
          detailParts.push(`${sign < 0 ? '-' : '+'}${val}`);
        }
      }
    }

    if (!matchedAny) {
      return { result: 0, details: '(0)' };
    }

    return {
      result: total,
      details: `(${detailParts.join(' ')})`
    };
  }

  public roll(request: RollRequest): RollResponse {
    const segments = parseRollSegments(request.text);
    const items: RollResultItem[] = segments.map(seg => {
      const evaluated = this.evaluateFormula(seg.formula);
      return {
        type: 'dicemsg',
        input: seg.formula,
        result: evaluated.result,
        details: evaluated.details,
        pre: seg.pre,
        post: seg.post
      };
    });

    return {
      provider: 'local',
      usedFallback: false,
      message: {
        content: {
          items
        }
      }
    };
  }
}

/**
 * Rolz.org Room API provider (POST https://rolz.org/api/post).
 */
export class RolzRoomRollService implements IRollService {
  public readonly name: RollProvider = 'rolz-room';
  private transport: RollHttpTransport;

  constructor(transport: RollHttpTransport) {
    this.transport = transport;
  }

  public roll(request: RollRequest): RollResponse | null {
    const room = (request.room || '').trim();
    if (!room) return null;

    const apiText = formatRollTextForRolzApi(request.text);
    const httpRes = this.transport.post('https://rolz.org/api/post', {
      room,
      text: apiText,
      from: request.from || 'Character Sheet Viewer'
    });

    if (!httpRes || httpRes.statusCode < 200 || httpRes.statusCode >= 300 || !httpRes.body) {
      return null;
    }

    try {
      const data = JSON.parse(httpRes.body);
      const items = data?.message?.content?.items;
      if (!Array.isArray(items) || items.length === 0) {
        return null;
      }
      return {
        provider: 'rolz-room',
        usedFallback: false,
        message: {
          content: {
            items
          }
        }
      };
    } catch {
      return null;
    }
  }
}

/**
 * Rolz.org Roomless API provider (GET https://rolz.org/api/?<dice>.json).
 * Allows rolling via Rolz even when a character sheet has no Rolz Room ID configured.
 */
export class RolzApiRollService implements IRollService {
  public readonly name: RollProvider = 'rolz-api';
  private transport: RollHttpTransport;

  constructor(transport: RollHttpTransport) {
    this.transport = transport;
  }

  public roll(request: RollRequest): RollResponse | null {
    const segments = parseRollSegments(request.text);
    if (segments.length === 0) return null;

    const items: RollResultItem[] = [];
    for (const seg of segments) {
      const cleanFormula = seg.formula.replace(/\s+/g, '');
      const url = `https://rolz.org/api/?${encodeURIComponent(cleanFormula)}.json`;
      const httpRes = this.transport.get(url);
      if (!httpRes || httpRes.statusCode < 200 || httpRes.statusCode >= 300 || !httpRes.body) {
        return null;
      }

      try {
        const data = JSON.parse(httpRes.body);
        const resultNum = typeof data.result === 'number' ? data.result : parseInt(String(data.result ?? ''), 10);
        if (isNaN(resultNum)) {
          return null;
        }
        items.push({
          type: 'dicemsg',
          input: data.code || seg.formula,
          result: resultNum,
          details: normalizeRolzDetails(data.details),
          pre: seg.pre,
          post: seg.post
        });
      } catch {
        return null;
      }
    }

    return {
      provider: 'rolz-api',
      usedFallback: false,
      message: {
        content: {
          items
        }
      }
    };
  }
}

/**
 * Composite rolling service:
 * - If a Rolz room is provided: tries RolzRoomRollService -> falls back to LocalRollService.
 * - If no room is provided: tries RolzApiRollService (roomless) -> falls back to LocalRollService.
 */
export class CompositeRollService implements IRollService {
  public readonly name: RollProvider = 'rolz-room';
  private roomService: IRollService;
  private apiService: IRollService;
  private localService: IRollService;

  constructor(roomService: IRollService, apiService: IRollService, localService: IRollService) {
    this.roomService = roomService;
    this.apiService = apiService;
    this.localService = localService;
  }

  public roll(request: RollRequest): RollResponse {
    const hasRoom = Boolean(request.room && request.room.trim() !== '');
    const primary = hasRoom ? this.roomService : this.apiService;

    try {
      const primaryResult = primary.roll(request);
      if (primaryResult && primaryResult.message?.content?.items?.length > 0) {
        return primaryResult;
      }
    } catch (e) {
      console.warn(`Primary roll service (${primary.name}) failed, falling back to local:`, e);
    }

    const fallbackResult = this.localService.roll(request)!;
    return {
      ...fallbackResult,
      provider: 'local',
      usedFallback: true
    };
  }
}

/**
 * Default Google Apps Script UrlFetchApp HTTP transport.
 */
export function createGasHttpTransport(): RollHttpTransport {
  return {
    post(url: string, payload: Record<string, string>) {
      if (typeof UrlFetchApp === 'undefined') return null;
      try {
        const res = UrlFetchApp.fetch(url, {
          method: 'post',
          payload,
          muteHttpExceptions: true
        });
        return {
          statusCode: res.getResponseCode(),
          body: res.getContentText()
        };
      } catch (e) {
        console.error('RollHttpTransport.post failed:', e);
        return null;
      }
    },
    get(url: string) {
      if (typeof UrlFetchApp === 'undefined') return null;
      try {
        const res = UrlFetchApp.fetch(url, {
          method: 'get',
          muteHttpExceptions: true
        });
        return {
          statusCode: res.getResponseCode(),
          body: res.getContentText()
        };
      } catch (e) {
        console.error('RollHttpTransport.get failed:', e);
        return null;
      }
    }
  };
}

let activeRollService: IRollService | null = null;

export function getRollService(): IRollService {
  if (!activeRollService) {
    const transport = createGasHttpTransport();
    activeRollService = new CompositeRollService(
      new RolzRoomRollService(transport),
      new RolzApiRollService(transport),
      new LocalRollService()
    );
  }
  return activeRollService;
}

export function setRollService(service: IRollService | null): void {
  activeRollService = service;
}
