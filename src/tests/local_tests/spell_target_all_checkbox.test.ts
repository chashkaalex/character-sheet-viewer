import { renderTargetSelector } from '../../client/ts/spells/spell_popup';
import { setCharacterRep } from '../../client/ts/state';

describe('Spell & Action Target Selector "All" Checkbox', () => {
  beforeEach(() => {
    setCharacterRep({
      name: 'Bess Mockston',
      partyNickname: 'Bess',
      partyMembers: ['Bess', 'Thror', 'Dein', 'Morty']
    } as any);
  });

  test('renders "All" checkbox for Party and MultipleCreatures target types when party members exist', () => {
    const partyHtml = renderTargetSelector('Party');
    expect(partyHtml).toContain('name="spellTargetAll"');
    expect(partyHtml).toContain('<strong>All</strong>');
    expect(partyHtml).toContain('value="Self"');
    expect(partyHtml).toContain('value="Thror"');
    expect(partyHtml).toContain('value="Dein"');
    expect(partyHtml).toContain('value="Morty"');

    const multiHtml = renderTargetSelector('MultipleCreatures');
    expect(multiHtml).toContain('name="spellTargetAll"');
    expect(multiHtml).toContain('<strong>All</strong>');
  });

  test('does not render "All" checkbox for single-target, Self, or solo character without other party members', () => {
    expect(renderTargetSelector('Self')).not.toContain('name="spellTargetAll"');
    expect(renderTargetSelector('OneAlly')).not.toContain('name="spellTargetAll"');
    expect(renderTargetSelector('OneCreature')).not.toContain('name="spellTargetAll"');

    setCharacterRep({
      name: 'Solo Hero',
      partyNickname: 'Solo',
      partyMembers: ['Solo']
    } as any);
    expect(renderTargetSelector('Party')).not.toContain('name="spellTargetAll"');
  });
});
