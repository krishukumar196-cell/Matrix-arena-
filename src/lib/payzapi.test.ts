import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatExactInr,
  normalizePayzapiStatus,
  parsePayzapiCreateOrderResponse,
  parsePayzapiOrderStatusResponse,
  sanitizePayzapiCheckoutUrl,
  sanitizePayzapiQrSrc,
  sanitizePayzapiUpiLink,
} from './payzapi';

describe('payzapi helpers', () => {
  it('parses flat and nested create-order responses accurately', () => {
    const flat = parsePayzapiCreateOrderResponse(
      {
        clientOrderId: 'ORD_123',
        payable_amount: 100.25,
        qr_code: 'https://payzapi.example.com/qr/123.png',
        upi_link: 'upi://pay?pa=merchant@fam&am=100.25',
        checkout_url: 'https://payzapi.example.com/checkout/123',
        status: 'pending',
      },
      100,
    );
    assert.equal(flat.clientOrderId, 'ORD_123');
    assert.equal(flat.payableAmount, 100.25);
    assert.equal(flat.qrCode, 'https://payzapi.example.com/qr/123.png');
    assert.equal(flat.upiLink, 'upi://pay?pa=merchant@fam&am=100.25');
    assert.equal(flat.checkoutUrl, 'https://payzapi.example.com/checkout/123');
    assert.equal(flat.status, 'pending');

    const nested = parsePayzapiCreateOrderResponse(
      {
        data: {
          client_order_id: 'ORD_456',
          payable_amount: '50.10',
          qr_code: 'data:image/png;base64,iVBORw0KGgo=',
          upi_link: 'upi://pay?pa=test@ybl&am=50.10',
          checkout_url: 'https://payzapi.example.com/pay/456',
        },
      },
      50,
    );
    assert.equal(nested.clientOrderId, 'ORD_456');
    assert.equal(nested.payableAmount, 50.1);
    assert.equal(nested.qrCode, 'data:image/png;base64,iVBORw0KGgo=');
  });

  it('throws when create-order response lacks an order ID', () => {
    assert.throws(() => parsePayzapiCreateOrderResponse({ status: 'pending' }, 100));
  });

  it('parses order status responses and detects approved strictly', () => {
    assert.equal(normalizePayzapiStatus('approved'), 'approved');
    assert.equal(normalizePayzapiStatus('PAID'), 'approved');
    assert.equal(normalizePayzapiStatus('pending'), 'pending');
    assert.equal(normalizePayzapiStatus('expired'), 'expired');

    const parsed = parsePayzapiOrderStatusResponse(
      { order: { clientOrderId: 'ORD_789', status: 'approved', points: 100 } },
      'ORD_FALLBACK',
    );
    assert.equal(parsed.clientOrderId, 'ORD_789');
    assert.equal(parsed.status, 'approved');
    assert.equal(parsed.points, 100);
  });

  it('sanitizes qr_code, upi_link, and checkout_url against unsafe schemes', () => {
    assert.equal(sanitizePayzapiQrSrc('javascript:alert(1)'), null);
    assert.equal(sanitizePayzapiQrSrc('data:text/html,<script>x</script>'), null);
    assert.equal(sanitizePayzapiQrSrc('data:image/png;base64,abc123=='), 'data:image/png;base64,abc123==');
    assert.equal(sanitizePayzapiUpiLink('upi://pay?pa=a@b&am=10'), 'upi://pay?pa=a@b&am=10');
    assert.equal(sanitizePayzapiUpiLink('javascript:alert(1)'), null);
    assert.equal(sanitizePayzapiCheckoutUrl('https://matrix-admin-rho.vercel.app/pay/1'), 'https://matrix-admin-rho.vercel.app/pay/1');
    assert.equal(sanitizePayzapiCheckoutUrl('data:text/html,hi'), null);
  });

  it('formats exact payable INR preserving paise when non-integer', () => {
    assert.equal(formatExactInr(100), '₹100');
    assert.equal(formatExactInr(100.25), '₹100.25');
    assert.equal(formatExactInr(50.1), '₹50.10');
  });
});
