import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

/**
 * Email notification templates. In this demo nothing is sent: rendered emails are written to
 * apps/api/outbox/ (development) so they can be previewed in a browser. Swap `deliver` for an
 * SMTP/SES transport in a real deployment.
 */
const layout = (title: string, body: string) => `<!doctype html><html><body style="margin:0;background:#f1f3f6;font-family:Inter,Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:4px;overflow:hidden">
<tr><td style="background:#2874f0;padding:16px 24px;color:#fff;font-size:20px;font-weight:700;font-style:italic">Kartzy <span style="font-size:11px;font-weight:400;color:#ffe500">demo</span></td></tr>
<tr><td style="padding:24px;color:#212121;font-size:14px;line-height:20px"><h2 style="margin:0 0 12px;font-size:18px">${title}</h2>${body}</td></tr>
<tr><td style="padding:16px 24px;background:#fafafa;color:#878787;font-size:11px">Kartzy is an independent demonstration project. No real orders are fulfilled and no real money is charged.</td></tr>
</table></td></tr></table></body></html>`;

export const templates = {
  orderPlaced: (o: { name: string; orderNumber: string; total: string; items: Array<{ title: string; qty: number }> }) => ({
    subject: `Order placed: ${o.orderNumber}`,
    html: layout(`Hi ${o.name}, your order is confirmed`, `<p>Order <b>${o.orderNumber}</b> · Amount <b>${o.total}</b></p><ul>${o.items.map((i) => `<li>${i.title} × ${i.qty}</li>`).join('')}</ul><p>We'll let you know when it ships.</p>`),
  }),
  orderStatus: (o: { name: string; orderNumber: string; status: string }) => ({
    subject: `${o.status}: ${o.orderNumber}`,
    html: layout(`Order update`, `<p>Hi ${o.name}, your order <b>${o.orderNumber}</b> is now <b>${o.status}</b>.</p>`),
  }),
  passwordReset: (o: { name: string; link: string }) => ({
    subject: 'Reset your Kartzy password',
    html: layout('Reset your password', `<p>Hi ${o.name}, use the link below within 30 minutes.</p><p><a href="${o.link}" style="background:#fb641b;color:#fff;padding:10px 18px;text-decoration:none;border-radius:2px">Reset password</a></p>`),
  }),
  priceDrop: (o: { name: string; title: string; price: string; link: string }) => ({
    subject: `Price dropped: ${o.title}`,
    html: layout('Good news — price dropped', `<p>Hi ${o.name}, <b>${o.title}</b> is now <b>${o.price}</b>.</p><p><a href="${o.link}">View product</a></p>`),
  }),
};

@Injectable()
export class Mailer {
  private log = new Logger('Mailer');
  deliver(to: string | null | undefined, mail: { subject: string; html: string }) {
    if (!to) return;
    if (process.env.NODE_ENV === 'production') { this.log.log(`[demo] email suppressed: ${mail.subject}`); return; }
    try {
      const dir = join(process.cwd(), 'outbox');
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `${Date.now()}-${mail.subject.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}.html`);
      writeFileSync(file, mail.html);
      this.log.log(`[demo] email "${mail.subject}" → outbox/${file.split('/').pop()}`);
    } catch { /* ignore */ }
  }
}

@Global()
@Module({ providers: [Mailer], exports: [Mailer] })
export class MailerModule {}
