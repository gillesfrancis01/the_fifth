import Stripe from 'stripe'
import { syncReveillonBuyerToBrevo } from '@/utils/brevo'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const signingSecret = process.env.STRIPE_REVEILLON_WEBHOOK_SECRET
  const paymentLink = process.env.STRIPE_REVEILLON_PAYMENT_LINK_ID
  if (!signingSecret || !paymentLink) {
    return Response.json({ error: 'Webhook not configured.' }, { status: 503 })
  }

  const signature = request.headers.get('stripe-signature')
  if (!signature) {
    return Response.json({ error: 'Missing Stripe signature.' }, { status: 400 })
  }

  let event: Stripe.Event
  try {
    event = Stripe.webhooks.constructEvent(await request.text(), signature, signingSecret)
  } catch {
    return Response.json({ error: 'Invalid Stripe signature.' }, { status: 400 })
  }

  if (!event.livemode || (
    event.type !== 'checkout.session.completed' &&
    event.type !== 'checkout.session.async_payment_succeeded'
  )) {
    return Response.json({ received: true })
  }

  const session = event.data.object
  if (session.payment_link !== paymentLink || session.payment_status !== 'paid') {
    return Response.json({ received: true })
  }

  const email = session.customer_details?.email?.trim()
  if (!email) {
    return Response.json({ error: 'Paid checkout is missing a customer email.' }, { status: 422 })
  }

  try {
    await syncReveillonBuyerToBrevo(email)
  } catch {
    console.error('Brevo buyer sync failed for Stripe event', event.id)
    return Response.json({ error: 'Buyer sync failed.' }, { status: 502 })
  }

  return Response.json({ received: true })
}
