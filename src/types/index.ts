export interface events {
    $id: string,
    name: string,
    description: string,
    date: string,
    adresse: string,
    openingTime?: string,
    locationName?: string,
    locationFullAddress?: string,
    phone?: string,
    image: string,
    teaser: string,
    description_sections: string[],
    description_sections_en?: string[],
    description_sections_fr?: string[]
}
export interface Ticket {
    $id: string
    name: string
    advantages: string[]
    price: number
    available: boolean | null
    quantity: number
    event?: string
}
export interface TicketWithAvailability extends Ticket {
    sold: number
    remaining: number
}
export interface Customer {
    $id: string
    fullName: string
    email: string
    phone: string
    $createdAt: string
}
export interface Reservation {
    status: string
    $id: string
    customer_ID: string
    event_ID: string
    ticket_ID: string
    paymentIntent: string
    available?: boolean
    $createdAt?: string
}

export interface Scanner {
    $id: string
    name: string
    username: string
    passwordHash: string
    passwordSalt: string
    eventId: string
    active: boolean
    $createdAt?: string
}

export type ScannerSummary = Omit<Scanner, 'passwordHash' | 'passwordSalt'>

export interface service {
    id: string,
    title: string,
    description: string,
}
export interface portfolio {
    id: number | string,
    name: string,
    image: string,
    client: string,
    description: string
}
/** A portfolio project stored in the Appwrite `portfolio` collection. */
export interface PortfolioItem {
    $id: string
    name_fr: string
    name_en: string
    client?: string | null
    description_fr: string
    description_en: string
    /** Appwrite file ID in the events bucket (or a site path such as /portfolio/event1.jpg). */
    image: string
    $createdAt?: string
}

export interface testimonial {
    id: number,
    userImg: string,
    userName: string,
    rate: string,
    userMessage: string,
}

export interface Gallery {
    $id: string
    event: string
    images: string[]
    video?: string | null
}

export interface PromoCode {
    $id: string
    code: string
    type: 'percentage' | 'fixed'
    value: number
    active: boolean
}

export interface Provider {
    $id: string
    name: string
    email: string
    phone: string
    specialty: string
    portfolio: string
    eventId?: string | null
    message?: string | null
    status: 'pending' | 'accepted' | 'rejected'
    $createdAt?: string
}

export interface ContactMessage {
    $id: string
    name: string
    email: string
    phone?: string | null
    subject?: string | null
    message: string
    $createdAt?: string
}