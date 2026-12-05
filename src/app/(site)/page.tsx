import HomePage from '@/components/HomePage'
import { getPortfolio } from '@/app/actions/portfolio'

// Regenerated when the portfolio changes in the admin (revalidatePath), and hourly as a safety net.
export const revalidate = 3600

export default async function Home() {
  const portfolio = await getPortfolio()
  return <HomePage portfolio={portfolio} />
}
