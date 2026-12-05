import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createAdminClient } from "../../../../config/appwrite"
import { Query } from "node-appwrite"
import { PromoCode } from "@/types"
import { countSoldByTicket } from "@/utils/ticketAvailability"

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string,)

// Stripe refuses card payments below 0.50 CAD.
const MIN_CHARGE_CENTS = 50

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const PROV_TAX_RATES: Record<string, number> = {
  QC: 0.14975,
  ON: 0.13,
  BC: 0.12,
  AB: 0.05,
  MB: 0.12,
  NB: 0.15,
  NL: 0.15,
  NS: 0.15,
  PE: 0.15,
  SK: 0.11,
  NT: 0.05,
  NU: 0.05,
  YT: 0.05,
}

function badRequest(error: string) {
  return NextResponse.json({ error }, { status: 400 })
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

// The client only says what it wants to buy; the price, availability and event
// all come from Appwrite, and a payment is only opened if it can be fulfilled.
export async function POST(req: NextRequest) {
  try {
    const { ticket, name, email, phone, quantity, promoCode, eventId, province } = await req.json()

    const buyerName = text(name)
    const buyerEmail = text(email)
    const buyerPhone = text(phone)

    if (!ticket?.$id || !text(eventId)) {
      return badRequest('Ticket invalide')
    }
    if (!buyerName || !buyerPhone || !EMAIL_PATTERN.test(buyerEmail)) {
      return badRequest('Veuillez renseigner un nom, un courriel valide et un numéro de téléphone.')
    }

    const ticketQuantity = Number(quantity)
    if (!Number.isInteger(ticketQuantity) || ticketQuantity < 1) {
      return badRequest('Quantité invalide')
    }

    const { databases } = await createAdminClient()
    const databaseId = process.env.NEXT_PUBLIC_DATABASE!

    const [ticketDoc, eventDoc] = await Promise.all([
      databases.getDocument(databaseId, process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_TICKET!, ticket.$id),
      databases.getDocument(databaseId, process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS!, eventId),
    ])

    const ticketEventId = typeof ticketDoc.event === 'string' ? ticketDoc.event : ticketDoc.event?.$id
    if (ticketEventId !== eventDoc.$id) {
      return badRequest('Ce billet ne correspond pas à cet événement.')
    }
    if (new Date(eventDoc.date).getTime() < Date.now()) {
      return badRequest('Cet événement est terminé.')
    }
    if (ticketDoc.available !== true) {
      return badRequest('Ce billet n’est pas disponible à la vente.')
    }

    const sold = (await countSoldByTicket(databases, eventDoc.$id)).get(ticketDoc.$id) ?? 0
    const remaining = Math.max(Number(ticketDoc.quantity ?? 0) - sold, 0)
    if (ticketQuantity > remaining) {
      return badRequest(
        remaining === 0 ? 'Ce billet est épuisé.' : `Il ne reste que ${remaining} billet${remaining > 1 ? 's' : ''}.`
      )
    }

    const subtotal = ticketDoc.price * ticketQuantity
    let finalAmount = subtotal

    // Server-side Promo Validation
    if (promoCode) {
      try {
        const { documents } = await databases.listDocuments(
          databaseId,
          process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_PROMO_CODES!,
          [
            Query.equal('code', promoCode),
            Query.equal('active', true)
          ]
        )

        if (documents.length > 0) {
          const promo = documents[0] as unknown as PromoCode
          if (promo.type === 'percentage') {
            finalAmount = finalAmount - (finalAmount * (Math.min(promo.value, 100) / 100))
          } else if (promo.type === 'fixed') {
            finalAmount = Math.max(0, finalAmount - promo.value)
          }
        }
      } catch (error) {
        console.error("Promo validation error in payment intent", error)
      }
    }

    const discount = subtotal - finalAmount

    // Calculate and apply taxes
    const taxRate = PROV_TAX_RATES[province as string] ?? 0.0
    const taxAmount = finalAmount * taxRate
    finalAmount = finalAmount + taxAmount

    const amountInCents = Math.round(finalAmount * 100) // Stripe expects integers
    if (amountInCents < MIN_CHARGE_CENTS) {
      return badRequest('Ce billet ne peut pas être acheté en ligne (montant inférieur au minimum de paiement). Veuillez nous contacter.')
    }

    const paymentIntent = await stripe.paymentIntents.create({
      amount: amountInCents,
      currency: 'cad',
      metadata: {
        ticketId: ticketDoc.$id,
        eventId: eventDoc.$id,
        name: buyerName,
        email: buyerEmail,
        phone: buyerPhone,
        quantity: ticketQuantity,
        promoCode: promoCode || null,
        // Price breakdown, read by the admin statistics (promo code discounts).
        subtotalCents: Math.round(subtotal * 100),
        discountCents: Math.round(discount * 100),
        taxCents: Math.round(taxAmount * 100),
        province: typeof province === 'string' ? province.slice(0, 10) : null,
      },
      receipt_email: buyerEmail,
    })

    return NextResponse.json({ clientSecret: paymentIntent.client_secret })
  } catch (error) {
    console.error('Payment intent error:', error)
    return NextResponse.json({ error: 'Impossible de créer le paiement. Veuillez réessayer.' }, { status: 500 })
  }
}
