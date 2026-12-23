import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterBookedRegistrationsForUser,
  getMyMatchStageTab,
  isTournamentJoinable,
  matchesCustomOrStandardMode,
  resolveBannerLink,
  resolveModeRouteParam,
} from './playerConfigHelpers';

describe('resolveModeRouteParam', () => {
  it('keeps standard mode keys and FOLDER__ params unchanged', () => {
    assert.equal(resolveModeRouteParam({ key: 'BR_SOLO', label: 'BR Solo' }), 'BR_SOLO');
    assert.equal(
      resolveModeRouteParam({ key: 'FOLDER__UMP%20HEADSHOT', label: 'UMP Headshot' }),
      'FOLDER__UMP%20HEADSHOT',
    );
  });

  it('encodes custom keys using filterTag or label', () => {
    assert.equal(
      resolveModeRouteParam({ key: 'CUSTOM', filterTag: 'UMP Headshot', label: 'UMP Custom' }),
      'FOLDER__UMP%20HEADSHOT',
    );
    assert.equal(
      resolveModeRouteParam({ key: 'CUSTOM_MODE', label: 'Desert Eagle' }),
      'FOLDER__DESERT%20EAGLE',
    );
  });
});

describe('matchesCustomOrStandardMode', () => {
  it('matches standard mode keys accurately', () => {
    assert.equal(
      matchesCustomOrStandardMode(
        { mode: 'BR_SQUAD', title: 'Bermuda Sunday', rules: 'Standard rules' },
        { key: 'BR_SQUAD', label: 'BR Squad' },
      ),
      true,
    );
    assert.equal(
      matchesCustomOrStandardMode(
        { mode: 'BR_SOLO', title: 'Bermuda Solo', rules: 'Standard rules' },
        { key: 'BR_SQUAD', label: 'BR Squad' },
      ),
      false,
    );
  });

  it('matches custom admin modes via [FOLDER: ...] tag, title, or rules keyword', () => {
    const customMode = {
      key: 'FOLDER__UMP%20HEADSHOT',
      label: 'UMP Only',
      filterTag: 'UMP Headshot',
    };

    assert.equal(
      matchesCustomOrStandardMode(
        { mode: 'CS_1V1', title: 'Room #1', rules: '[FOLDER: UMP Headshot] Only UMP allowed' },
        customMode,
      ),
      true,
    );
    assert.equal(
      matchesCustomOrStandardMode(
        { mode: 'CS_1V1', title: 'Night UMP Headshot Cup', rules: 'No grenades' },
        customMode,
      ),
      true,
    );
    assert.equal(
      matchesCustomOrStandardMode(
        { mode: 'CS_1V1', title: 'M1887 Duel', rules: 'Shotgun only' },
        customMode,
      ),
      false,
    );
  });
});

describe('browse joinable & My Matches booking filters', () => {
  it('only treats upcoming tournaments as joinable for browse screens', () => {
    assert.equal(isTournamentJoinable('upcoming'), true);
    assert.equal(isTournamentJoinable('live'), false);
    assert.equal(isTournamentJoinable('completed'), false);
    assert.equal(isTournamentJoinable('cancelled'), false);
  });

  it('maps tournament statuses to My Matches Upcoming, Live, and Completed tabs', () => {
    assert.equal(getMyMatchStageTab('upcoming'), 'upcoming');
    assert.equal(getMyMatchStageTab('live'), 'live');
    assert.equal(getMyMatchStageTab('completed'), 'completed');
    assert.equal(getMyMatchStageTab('cancelled'), 'completed');
  });

  it('strictly filters My Matches to registrations matching currentUser.uid and existing booked tournaments', () => {
    const regs = [
      { id: 't1_u1', userId: 'u1', tournamentId: 't1' },
      { id: 't2_u1', userId: 'u1', tournamentId: 't2' },
      { id: 't3_u1', userId: 'u1', tournamentId: 't3' },
      { id: 't1_u2', userId: 'u2', tournamentId: 't1' },
    ];
    const tourneys = {
      t1: { status: 'upcoming' as const },
      t2: { status: 'live' as const },
      t3: { status: 'completed' as const },
      t4_unbooked: { status: 'upcoming' as const },
    };

    assert.deepEqual(
      filterBookedRegistrationsForUser(regs, tourneys, 'u1', 'upcoming').map((r) => r.id),
      ['t1_u1'],
    );
    assert.deepEqual(
      filterBookedRegistrationsForUser(regs, tourneys, 'u1', 'live').map((r) => r.id),
      ['t2_u1'],
    );
    assert.deepEqual(
      filterBookedRegistrationsForUser(regs, tourneys, 'u1', 'completed').map((r) => r.id),
      ['t3_u1'],
    );
    assert.deepEqual(filterBookedRegistrationsForUser(regs, tourneys, null, 'upcoming'), []);
  });
});

describe('resolveBannerLink', () => {
  it('opens valid https:// and http:// URLs as exact external links', () => {
    assert.deepEqual(resolveBannerLink('https://t.me/matrixarena'), {
      kind: 'external',
      href: 'https://t.me/matrixarena',
    });
    assert.deepEqual(resolveBannerLink('  http://example.com/promo?ref=1  '), {
      kind: 'external',
      href: 'http://example.com/promo?ref=1',
    });
  });

  it('routes single-slash paths internally and rejects protocol-relative // links', () => {
    assert.deepEqual(resolveBannerLink('/wallet'), { kind: 'internal', to: '/wallet' });
    assert.deepEqual(resolveBannerLink('/browse/paid'), { kind: 'internal', to: '/browse/paid' });
    assert.deepEqual(resolveBannerLink('//evil.example.com'), { kind: 'none' });
  });

  it('blocks unsafe schemes and returns none for empty or invalid links', () => {
    assert.deepEqual(resolveBannerLink(''), { kind: 'none' });
    assert.deepEqual(resolveBannerLink('   '), { kind: 'none' });
    assert.deepEqual(resolveBannerLink(undefined), { kind: 'none' });
    assert.deepEqual(resolveBannerLink(null), { kind: 'none' });
    assert.deepEqual(resolveBannerLink('javascript:alert(1)'), { kind: 'none' });
    assert.deepEqual(resolveBannerLink('data:text/html,<script>alert(1)</script>'), { kind: 'none' });
    assert.deepEqual(resolveBannerLink('vbscript:msgbox(1)'), { kind: 'none' });
    assert.deepEqual(resolveBannerLink('file:///etc/passwd'), { kind: 'none' });
    assert.deepEqual(resolveBannerLink('https://'), { kind: 'none' });
    assert.deepEqual(resolveBannerLink('not-a-valid-link'), { kind: 'none' });
  });
});

