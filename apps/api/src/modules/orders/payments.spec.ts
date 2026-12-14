import { BadRequestException, NotFoundException } from '@nestjs/common';
import { createHmac } from 'crypto';
import { PaymentsController } from './orders.module';

/**
 * Signature checks for Razorpay test mode, built from Razorpay's documented scheme:
 *  - Checkout:  razorpay_signature  = HMAC_SHA256(order_id + "|" + razorpay_payment_id, key_secret)
 *  - Webhooks:  X-Razorpay-Signature = HMAC_SHA256(raw request body, webhook_secret)
 * No network call is made. Prisma and the orders service are stubbed.
 */
const sign = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex');

const KEY_SECRET = 'test_key_secret_for_unit_tests';
const WEBHOOK_SECRET = 'test_webhook_secret_for_unit_tests';
const user = { id: 'user-1', role: 'CUSTOMER' } as never;
const payment = { id: 'pmt-1', provider: 'RAZORPAY', providerOrderId: 'order_IluGWxBm9U8zJ8', status: 'CREATED', order: { userId: 'user-1' } };

function setup() {
  const orders = { capture: jest.fn().mockResolvedValue({ ok: true }), fail: jest.fn().mockResolvedValue(undefined) };
  const prisma = { payment: { findUnique: jest.fn().mockResolvedValue(payment) } };
  return { orders, prisma, ctl: new PaymentsController(orders as never, prisma as never) };
}

const env = { ...process.env };
beforeEach(() => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_unit';
  process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
});
afterAll(() => { process.env = env; });

describe('Razorpay checkout signature (POST /payments/verify)', () => {
  const dto = (signature: string) => ({ paymentId: 'pmt-1', providerOrderId: payment.providerOrderId, providerPaymentId: 'pay_29QQoUBi66xm2f', signature });

  it('captures when the signature matches order_id|payment_id signed with the key secret', async () => {
    const { ctl, orders } = setup();
    await ctl.verify(user, dto(sign(KEY_SECRET, `${payment.providerOrderId}|pay_29QQoUBi66xm2f`)));
    expect(orders.capture).toHaveBeenCalledWith('pmt-1', 'pay_29QQoUBi66xm2f', expect.any(String), 'verified signature');
    expect(orders.fail).not.toHaveBeenCalled();
  });

  it('rejects a signature made with the wrong secret and marks the payment failed', async () => {
    const { ctl, orders } = setup();
    await expect(ctl.verify(user, dto(sign('attacker-secret', `${payment.providerOrderId}|pay_29QQoUBi66xm2f`)))).rejects.toBeInstanceOf(BadRequestException);
    expect(orders.capture).not.toHaveBeenCalled();
    expect(orders.fail).toHaveBeenCalledWith('pmt-1', 'Signature verification failed');
  });

  it('rejects a valid signature replayed for a different payment id', async () => {
    const { ctl, orders } = setup();
    const replay = { ...dto(sign(KEY_SECRET, `${payment.providerOrderId}|pay_other`)), providerPaymentId: 'pay_29QQoUBi66xm2f' };
    await expect(ctl.verify(user, replay)).rejects.toBeInstanceOf(BadRequestException);
    expect(orders.capture).not.toHaveBeenCalled();
  });

  it("refuses another customer's payment without revealing it", async () => {
    const { ctl } = setup();
    await expect(ctl.verify({ id: 'user-2', role: 'CUSTOMER' } as never, dto('x'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses a provider order id that does not belong to the payment', async () => {
    const { ctl } = setup();
    await expect(ctl.verify(user, { ...dto('x'), providerOrderId: 'order_someone_else' })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Razorpay webhook (POST /payments/webhook/razorpay)', () => {
  const body = (event: string) => Buffer.from(JSON.stringify({ event, payload: { payment: { entity: { id: 'pay_29QQoUBi66xm2f', order_id: payment.providerOrderId, error_description: 'Card declined' } } } }));
  const req = (raw: Buffer) => ({ rawBody: raw }) as never;

  it('captures on payment.captured when the signature covers the exact raw body', async () => {
    const { ctl, orders, prisma } = setup();
    const raw = body('payment.captured');
    await expect(ctl.razorpayWebhook(req(raw), sign(WEBHOOK_SECRET, raw.toString()))).resolves.toEqual({ ok: true });
    expect(prisma.payment.findUnique).toHaveBeenCalledWith({ where: { providerOrderId: payment.providerOrderId } });
    expect(orders.capture).toHaveBeenCalledWith('pmt-1', 'pay_29QQoUBi66xm2f', null, 'razorpay webhook');
  });

  it('marks the payment failed on payment.failed', async () => {
    const { ctl, orders } = setup();
    const raw = body('payment.failed');
    await ctl.razorpayWebhook(req(raw), sign(WEBHOOK_SECRET, raw.toString()));
    expect(orders.fail).toHaveBeenCalledWith('pmt-1', 'Card declined');
  });

  it('rejects a body changed after signing', async () => {
    const { ctl, orders } = setup();
    const sig = sign(WEBHOOK_SECRET, body('payment.failed').toString());
    await expect(ctl.razorpayWebhook(req(body('payment.captured')), sig)).rejects.toBeInstanceOf(BadRequestException);
    expect(orders.capture).not.toHaveBeenCalled();
  });

  it('rejects a missing signature header', async () => {
    const { ctl } = setup();
    await expect(ctl.razorpayWebhook(req(body('payment.captured')), undefined as never)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects every webhook when no webhook secret is configured', async () => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    const { ctl, orders } = setup();
    const raw = body('payment.captured');
    await expect(ctl.razorpayWebhook(req(raw), sign('', raw.toString()))).rejects.toBeInstanceOf(BadRequestException);
    expect(orders.capture).not.toHaveBeenCalled();
  });
});
