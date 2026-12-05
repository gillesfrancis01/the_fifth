'use client'

import React from 'react'
import Image from 'next/image'
import { BsYoutube } from 'react-icons/bs'
import { FaFacebookF } from 'react-icons/fa6'
import useConstants from '@/hooks/useConstants'
import Link from 'next/link'
import Suscribe from './Suscribe'
import { useLanguage } from '@/context/LanguageContext'
import { useSiteSettings } from '@/context/SiteSettingsContext'
import { FaInstagram, FaTiktok } from 'react-icons/fa'
export const Footer = () => {
  const { t } = useLanguage()
  const settings = useSiteSettings()
  const { SideBarMenu } = useConstants()
  return (
    <div>
    <div className='max-md:text-center mt-32 lg:flex lg:w-[80vw] lg:m-auto lg:mt-32 lg:justify-between'>
      <div className='lg:w-[30%]'>
        <h3 className='max-md:uppercase  text-4xl  font-Josefin text-main font-bold '>
          {t('craftingEvents')}
        </h3>
        <p className='max-md:w-[70vw] mb-20 m-auto mt-10'>From concept to celebration, we bring your vision to life with precision, passion, and a touch of luxury. Let’s make every moment unforgettable.</p>
        <div className='flex text-3xl mb-10 gap-5 w-40 max-md:m-auto mt-10 '>
       {settings.facebookUrl && <Link href={settings.facebookUrl} aria-label="Facebook" className='p-2  bg-white text-black rounded-full '>  <FaFacebookF /></Link>}
       {settings.instagramUrl && <Link href={settings.instagramUrl} aria-label="Instagram" className='p-2  bg-white/10  rounded-full'> <FaInstagram /></Link>}
       {settings.youtubeUrl && <Link href={settings.youtubeUrl} aria-label="YouTube" className='p-2  bg-white text-black rounded-full'> <BsYoutube /> </Link>}
       {settings.tiktokUrl && <Link href={settings.tiktokUrl} aria-label="TikTok" className='p-2  bg-white/10  rounded-full'> <FaTiktok /> </Link>}

       </div>
      </div>
      <div className='mt-10'>
        <h2 className='font-Josefin text-main text-3xl'>{t('links')}</h2>
        <ul className='text-xl '>
          {SideBarMenu.map((item) => (
            <li key={item.id} className='py-3'><Link href={item.link}>{t(item.name)}</Link></li>
          ))}
        </ul>
      </div>
      <Suscribe />

    </div>
    <nav aria-label='Legal' className='flex flex-wrap justify-center gap-x-8 gap-y-2 px-6 pb-8 pt-4 text-sm text-white/60'>
      <Link href='/privacy-policy' className='hover:text-white transition-colors'>{t('privacyPolicy')}</Link>
      <Link href='/refund-policy' className='hover:text-white transition-colors'>{t('refundPolicy')}</Link>
    </nav>
    <div className='flex justify-between p-1 bg-[#262626] items-center px-14 max-md:px-6'>
       <Link href="/"><Image src="/logo.png" alt='logo-the-fifth' width={100} height={100} className='max-md:w-12 max-md:h-12'/></Link> 
       <span className="max-md:text-xs">Designed &amp; developed by <Link href="https://www.quartier-digital.com/" className="hover:text-main transition-colors">Quartier Digital</Link></span>
       </div>
    </div>
  )
}
