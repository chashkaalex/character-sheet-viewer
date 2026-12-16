import {
  CompositeRollService,
  LocalRollService,
  RolzApiRollService,
  RolzRoomRollService,
  RollHttpTransport,
  normalizeRolzDetails,
  parseRollSegments,
  setRollService
} from '../../server/services/roll_service';
import { RollDice } from '../../server/character/character_manipulation';
import { extractNaturalD20, extractRollLabel } from '../../client/ts/character/rolz_confirm';

describe('Virtualized RollService (Rolz Room, Roomless Rolz API, Local Fallback)', () => {
  afterEach(() => {
    setRollService(null);
  });

  test('LocalRollService evaluates single and multi-bracket formulas deterministically and produces extractNaturalD20-compatible details', () => {
    // Sequence of deterministic RNG values: 0.99 -> max die (20 on d20), 0.0 -> 1 on d20, 0.5 -> 5 on d8
    const seq = [0.99, 0.0, 0.5];
    let idx = 0;
    const local = new LocalRollService(() => seq[idx++ % seq.length]);

    const res = local.roll({
      text: 'Unarmed Attack: [d20+11] | Unarmed Flurry Attack: [d20+11]'
    });

    expect(res.provider).toBe('local');
    expect(res.message.content.items).toHaveLength(2);

    const first = res.message.content.items[0];
    expect(first.result).toBe(31); // 20 + 11
    expect(first.details).toBe('(20 +11)');
    expect(extractNaturalD20(first)).toBe(20);

    const second = res.message.content.items[1];
    expect(second.result).toBe(12); // 1 + 11
    expect(second.details).toBe('(1 +11)');
    expect(extractNaturalD20(second)).toBe(1);

    // Damage roll: 1d8+6 -> 5 + 6 = 11
    const dmgRes = local.roll({ text: '#1d8+6 #Waraxe Damage' });
    expect(dmgRes.message.content.items[0].result).toBe(11);
    expect(extractNaturalD20(dmgRes.message.content.items[0])).toBeNull();
  });

  test('RolzApiRollService calls roomless GET endpoint and normalizes details format', () => {
    const requestedUrls: string[] = [];
    const mockTransport: RollHttpTransport = {
      post: () => null,
      get: (url: string) => {
        requestedUrls.push(url);
        return {
          statusCode: 200,
          body: JSON.stringify({
            result: 25,
            details: '[ 14 +11 ]',
            code: 'd20+11'
          })
        };
      }
    };

    const apiService = new RolzApiRollService(mockTransport);
    const res = apiService.roll({ text: '#d20+11 #Unarmed Attack' });

    expect(requestedUrls).toEqual(['https://rolz.org/api/?d20%2B11.json']);
    expect(res).not.toBeNull();
    expect(res!.provider).toBe('rolz-api');
    expect(res!.usedFallback).toBe(false);
    expect(res!.message.content.items[0].result).toBe(25);
    expect(res!.message.content.items[0].details).toBe('(14 +11)');
    expect(extractNaturalD20(res!.message.content.items[0])).toBe(14);
  });

  test('CompositeRollService routes to rolz-room when room is set, rolz-api when room is absent, and falls back to local when Rolz fails', () => {
    const healthyTransport: RollHttpTransport = {
      post: () => ({
        statusCode: 200,
        body: JSON.stringify({
          message: {
            content: {
              items: [{ type: 'dicemsg', input: 'd20+5', result: 18, details: '(13 +5)' }]
            }
          }
        })
      }),
      get: () => ({
        statusCode: 200,
        body: JSON.stringify({ result: 19, details: '[ 14 +5 ]', code: 'd20+5' })
      })
    };

    const downTransport: RollHttpTransport = {
      post: () => ({ statusCode: 503, body: 'Service Unavailable' }),
      get: () => null
    };

    const local = new LocalRollService(() => 0.5); // 11 on d20

    // 1. Healthy with room -> rolz-room
    const compositeHealthy = new CompositeRollService(
      new RolzRoomRollService(healthyTransport),
      new RolzApiRollService(healthyTransport),
      local
    );
    const roomRes = compositeHealthy.roll({ room: 'myroom', text: '#d20+5 #Attack', from: 'Thror' });
    expect(roomRes.provider).toBe('rolz-room');
    expect(roomRes.usedFallback).toBe(false);
    expect(roomRes.message.content.items[0].result).toBe(18);

    // 2. Healthy without room -> rolz-api (roomless)
    const apiRes = compositeHealthy.roll({ room: '', text: '#d20+5 #Attack', from: 'Thror' });
    expect(apiRes.provider).toBe('rolz-api');
    expect(apiRes.usedFallback).toBe(false);
    expect(apiRes.message.content.items[0].result).toBe(19);

    // 3. Rolz down with room -> falls straight back to local
    const compositeDown = new CompositeRollService(
      new RolzRoomRollService(downTransport),
      new RolzApiRollService(downTransport),
      local
    );
    const fallbackRoom = compositeDown.roll({ room: 'myroom', text: '#d20+5 #Attack', from: 'Thror' });
    expect(fallbackRoom.provider).toBe('local');
    expect(fallbackRoom.usedFallback).toBe(true);
    expect(fallbackRoom.message.content.items[0].result).toBe(16); // 11 + 5

    // 4. Rolz down without room -> falls back to local
    const fallbackNoRoom = compositeDown.roll({ room: undefined, text: '#d20+5 #Attack', from: 'Thror' });
    expect(fallbackNoRoom.provider).toBe('local');
    expect(fallbackNoRoom.usedFallback).toBe(true);
    expect(fallbackNoRoom.message.content.items[0].result).toBe(16);
  });

  test('RollDice works without a room ID via injected RollService', () => {
    setRollService(new LocalRollService(() => 0.5)); // 5 on d8
    const roll = RollDice(undefined, '1d8+3', 'Thror', 'Cure Light Wounds');
    expect(roll).not.toBeNull();
    expect(roll!.total).toBe(8);
    expect(roll!.detail).toContain('rolled 1d8+3');
  });

  test('normalizeRolzDetails, parseRollSegments, and extractRollLabel preserve rich attack names', () => {
    expect(normalizeRolzDetails('[ 20 +11 ]')).toBe('(20 +11)');
    expect(extractRollLabel('#d20+11 #Unarmed Flurry Attack')).toBe('Unarmed Flurry Attack');
    expect(extractRollLabel('#d20+6 #Unarmed Attack (2nd)')).toBe('Unarmed Attack (2nd)');

    const segments = parseRollSegments('Unarmed Attack: [d20+11] | Unarmed Flurry Attack: [d20+11]');
    expect(segments).toHaveLength(2);
    expect(segments[0].pre).toContain('Unarmed Attack');
    expect(segments[0].formula).toBe('d20+11');
    expect(segments[1].pre).toContain('Unarmed Flurry Attack');
    expect(segments[1].formula).toBe('d20+11');
  });
});
