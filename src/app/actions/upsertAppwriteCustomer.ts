'use server'

import { Query } from 'appwrite'
import { createAdminClient } from '../../../config/appwrite'
import { ID } from 'node-appwrite'
import { createHash } from 'node:crypto'
import type { events, Ticket } from '@/types'
import { sendTicketConfirmationEmail } from '@/utils/sendTicketEmail'
import { syncContactToBrevo } from '@/utils/brevo'

interface CustomerInfo {
  fullName: string
  email: string
  phone: string
  eventId: string
  ticketId: string
  paymentIntent: string
  quantity: number
  // Only true when the customer ticked the opt-in box at checkout.
  newsletterConsent?: boolean
}

// A paid reservation gets an id derived from its Stripe payment, so replaying the
// same payment (page reload, double submit, forged request) hits Appwrite's
// "document already exists" error instead of creating more tickets. Manual
// bookings have no payment and keep random ids.
function reservationIdFor(paymentIntent: string, index: number) {
  if (!/^pi_[A-Za-z0-9]+$/.test(paymentIntent)) return ID.unique()
  const id = `${paymentIntent}_${index}`
  return id.length <= 36 ? id : createHash('sha256').update(id).digest('hex').slice(0, 36)
}

function isAlreadyExists(error: unknown) {
  return (error as { code?: number } | null)?.code === 409
}

export async function upsertAppwriteCustomer({
  fullName,
  email,
  phone,
  eventId,
  ticketId,
  paymentIntent,
  quantity,
  newsletterConsent = false,
}: CustomerInfo) {
  const { databases } = await createAdminClient()

  const dbId = process.env.NEXT_PUBLIC_DATABASE!
  const customerCol = process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_CUSTOMERS!
  const reservationCol = process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_RESERVATION!
  const eventCol = process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS!
  const ticketCol = process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_TICKET!

  let customerId: string

  // Cherche un client existant
  const existingCustomers = await databases.listDocuments(dbId, customerCol, [
    Query.equal('email', email),
  ])

  if (existingCustomers.documents.length > 0) {
    const existing = existingCustomers.documents[0]
    customerId = existing.$id
    await databases.updateDocument(dbId, customerCol, customerId, {
      fullName,
      phone,
    })
  } else {
    const newCustomer = await databases.createDocument(dbId, customerCol, ID.unique(), {
      fullName,
      email,
      phone,
    })
    customerId = newCustomer.$id
  }

  const eventDoc = (await databases.getDocument(dbId, eventCol, eventId)) as unknown as events
  const ticketDoc = (await databases.getDocument(dbId, ticketCol, ticketId)) as unknown as Ticket

  const attempts = await Promise.allSettled(
    Array.from({ length: Math.max(1, quantity) }, (_, i) =>
      databases.createDocument(dbId, reservationCol, reservationIdFor(paymentIntent, i), {
        customer_ID: customerId,
        event_ID: eventId,
        ticket_ID: ticketId,
        paymentIntent,
        available: true,
      })
    )
  )

  const reservations = []
  for (const attempt of attempts) {
    if (attempt.status === 'fulfilled') reservations.push(attempt.value)
    else if (!isAlreadyExists(attempt.reason)) throw attempt.reason
  }

  // Everything for this payment was already created by an earlier call:
  // do not email the tickets or sync the newsletter again.
  if (reservations.length === 0) return

  if (newsletterConsent) {
    try {
      await syncContactToBrevo({ email, fullName })
    } catch (error) {
      // A temporary Brevo issue must never prevent a paid customer from
      // receiving tickets. The deployment logs retain the failure for follow-up.
      console.error(`Failed to sync ${email} to Brevo:`, error)
    }
  }

  const emailPromises = reservations.map(async (reservation) => {
    try {
      await sendTicketConfirmationEmail({
        customerId,
        reservationId: reservation.$id,
        fullName,
        email,
        phone,
        event: eventDoc,
        ticket: ticketDoc,
        paymentIntent,
      })
    } catch (err) {
      console.error(`Failed to send email for reservation ${reservation.$id}:`, err)
    }
  })

  await Promise.allSettled(emailPromises)
}
