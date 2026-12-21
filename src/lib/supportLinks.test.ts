import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInstagramUrl,
  buildTelegramChannelUrl,
  buildTelegramUrl,
  buildWhatsappChannelUrl,
  buildWhatsappUrl,
  buildYoutubeUrl,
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

  it('builds safe YouTube, Instagram, Telegram Channel, and WhatsApp Channel URLs', () => {
    assert.equal(buildYoutubeUrl('@MatrixArena'), 'https://youtube.com/@MatrixArena');
    assert.equal(buildYoutubeUrl('https://youtube.com/@MatrixArena?sub_confirmation=1'), 'https://youtube.com/@MatrixArena?sub_confirmation=1');
    assert.equal(buildYoutubeUrl('javascript:alert(1)'), null);

    assert.equal(buildInstagramUrl('@matrix.arena'), 'https://instagram.com/matrix.arena');
    assert.equal(buildInstagramUrl('https://www.instagram.com/matrix.arena/'), 'https://www.instagram.com/matrix.arena/');
    assert.equal(buildInstagramUrl('data:text/html,<script>'), null);

    assert.equal(buildTelegramChannelUrl('https://t.me/+AbCdEf123'), 'https://t.me/+AbCdEf123');
    assert.equal(buildTelegramChannelUrl('@matrix_channel'), 'https://t.me/matrix_channel');

    assert.equal(
      buildWhatsappChannelUrl('https://whatsapp.com/channel/0029VaExample123'),
      'https://whatsapp.com/channel/0029VaExample123',
    );
    assert.equal(buildWhatsappChannelUrl('9876543210'), 'https://wa.me/919876543210');
    assert.equal(buildWhatsappChannelUrl('javascript:void(0)'), null);
  });
});
