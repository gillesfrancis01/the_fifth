'use server'

import { upsertAppwriteCustomer } from './upsertAppwriteCustomer'
import Stripe from 'stripe'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string)

interface ProcessReservationInfo {
    fullName: string
    email: string
    phone: string
    eventId: string
    ticketId: string
    paymentIntent: string
    quantity: number
    newsletterConsent?: boolean
}

// This is a public server action, and the success page builds its arguments from
// the URL, so nothing in `info` can be trusted. Tickets are only issued for a
// payment Stripe confirms as succeeded, and only for exactly what that payment
// was created for (ticket, event, quantity, buyer), as recorded by our own
// create-payment-intent route when the payment was opened.
export async function processReservation(info: ProcessReservationInfo) {
    try {
        if (!info.paymentIntent || !/^pi_[A-Za-z0-9]+$/.test(info.paymentIntent)) {
            return { success: false, error: 'Paiement introuvable.' }
        }

        let payment: Stripe.PaymentIntent
        try {
            payment = await stripe.paymentIntents.retrieve(info.paymentIntent)
        } catch (stripeErr) {
            console.error('Erreur de vérification Stripe', stripeErr)
            return { success: false, error: 'Impossible de vérifier votre paiement. Veuillez contacter le support.' }
        }

        if (payment.status !== 'succeeded') {
            return { success: false, error: 'Paiement non confirmé par la banque.' }
        }

        const paid = payment.metadata ?? {}
        const paidEmail = (payment.receipt_email ?? '').trim().toLowerCase()
        const quantityMatches = Number.isInteger(info.quantity) && Number(paid.quantity) === info.quantity

        if (
            paid.ticketId !== info.ticketId ||
            paid.eventId !== info.eventId ||
            !quantityMatches ||
            paidEmail !== info.email.trim().toLowerCase()
        ) {
            console.error('Paiement non conforme à la réservation demandée', { paymentIntent: info.paymentIntent })
            return { success: false, error: 'Ce paiement ne correspond pas à la réservation demandée.' }
        }

        await upsertAppwriteCustomer({
            fullName: paid.name || info.fullName,
            email: info.email.trim(),
            phone: paid.phone || info.phone,
            eventId: paid.eventId,
            ticketId: paid.ticketId,
            paymentIntent: payment.id,
            quantity: info.quantity,
            newsletterConsent: info.newsletterConsent === true,
        })

        return { success: true }
    } catch (error) {
        console.error('Error processing reservation:', error)
        return { success: false, error: (error instanceof Error && error.message) || 'Erreur lors du traitement de la réservation' }
    }
}
