'use server'
import { events } from "@/types";
import { createAdminClient } from "../../../config/appwrite"
import { Query } from "node-appwrite";


async function getAllEvents() {
    try{
        const {databases} = await createAdminClient();


        const {documents: events } = await databases.listDocuments(
            process.env.NEXT_PUBLIC_DATABASE,
            process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS,
            [Query.orderDesc('date'), Query.limit(1000)]

        );
        return events as unknown as events[]
    } catch(error) {
       console.error('failed to get evens', error);
    }
    
} 
export default getAllEvents;