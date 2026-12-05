'use server'
import { Ticket, TicketWithAvailability } from "@/types";
import { countSoldByTicket } from "@/utils/ticketAvailability";
import { createAdminClient } from "../../../config/appwrite"

import { Query } from "node-appwrite";

async function getAllTickets(id:string): Promise<TicketWithAvailability[]> {
    try{
        const {databases} = await createAdminClient();


        const {documents: tickets} = await databases.listDocuments(
            process.env.NEXT_PUBLIC_DATABASE,
            process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_TICKET,
            [
                Query.equal('event', [id])

            ]

        );
        const soldByTicket = await countSoldByTicket(databases, id);

        return (tickets as unknown as Ticket[]).map((ticket) => {
            const quantity = typeof ticket.quantity === 'number' ? ticket.quantity : Number(ticket.quantity ?? 0);
            const sold = soldByTicket.get(ticket.$id) ?? 0;
            const remaining = Math.max(quantity - sold, 0);

            return {
                ...ticket,
                quantity,
                sold,
                remaining,
            } satisfies TicketWithAvailability;
        });
    } catch(error) {
       console.error('failed to get evens', error);

       return [];
    }

}
export default getAllTickets;
