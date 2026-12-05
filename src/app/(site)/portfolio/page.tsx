import PortfolioPage from '@/components/PortfolioPage'
import { getPortfolio } from '@/app/actions/portfolio'

// Regenerated when the portfolio changes in the admin (revalidatePath), and hourly as a safety net.
export const revalidate = 3600

export default async function Page() {
  const portfolio = await getPortfolio()
  return <PortfolioPage portfolio={portfolio} />
}
