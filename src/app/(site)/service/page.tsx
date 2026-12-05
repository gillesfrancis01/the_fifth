import React from 'react'
import NextEvent from '@/components/NextEvent'
import PortfolioFull from '@/components/PortfolioFull'
import ServicesHeader from '@/components/ServicesHeader'
import { getPortfolio } from '@/app/actions/portfolio'

// Regenerated when the portfolio changes in the admin (revalidatePath), and hourly as a safety net.
export const revalidate = 3600

const page = async () => {
  const portfolio = await getPortfolio()
  return (
    <div className='flex flex-col'>
        <ServicesHeader />
        <PortfolioFull portfolio={portfolio} />
        <NextEvent />
    </div>
  )
}

export default page