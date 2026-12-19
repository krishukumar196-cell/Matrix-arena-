import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTelegramUrl,
  buildWhatsappUrl,
  formatTelegramDisplay,
  formatWhatsappDisplay,
} from './supportLinks.ts';

describe('supportLinks helpers', () => {
  it('formats Telegram handles with @ and builds safe https://t.me links', () => {
    assert.equal(formatTelegramDisplay('@matrix_support'), '@matrix_support');
    assert.equal(formatTelegramDisplay('matrix_support'), '@matrix_support');
    assert.equal(formatTelegramDisplay('https://t.me/matrix_arena_help'), '@matrix_arena_help');

    assert.equal(buildTelegramUrl('@matrix_support'), 'https://t.me/matrix_support');
    assert.equal(buildTelegramUrl('https://t.me/matrix_arena_help'), 'https://t.me/matrix_arena_help');
    assert.equal(buildTelegramUrl('   '), null);
  });

  it('normalizes 10-digit and country-coded WhatsApp numbers and rejects unsafe input', () => {
    assert.equal(formatWhatsappDisplay('9876543210'), '+91 9876543210');
    assert.equal(formatWhatsappDisplay('+91 98765-43210'), '+91 9876543210');
    assert.equal(formatWhatsappDisplay('https://wa.me/919876543210'), '+91 9876543210');

    assert.equal(buildWhatsappUrl('9876543210'), 'https://wa.me/919876543210');
    assert.equal(buildWhatsappUrl('+447911123456'), 'https://wa.me/447911123456');
    assert.equal(buildWhatsappUrl('javascript:alert(1)'), null);
    assert.equal(buildWhatsappUrl('1234'), null);
  });
});
