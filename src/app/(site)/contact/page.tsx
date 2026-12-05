'use client'

import React, { useEffect, useRef, useState, useTransition } from 'react'
import Image from 'next/image'

import { ctaClassName } from '@/components/CtaLink'
import { FaLocationDot, FaPhone } from "react-icons/fa6"
import { IoMailSharp } from "react-icons/io5"
import { createContactMessage } from '@/app/actions/contact'
import { useLanguage } from '@/context/LanguageContext'
import { useSiteSettings } from '@/context/SiteSettingsContext'
import { phoneHref } from '@/utils/siteSettingsShared'

const ContactPage = () => {
  const { t } = useLanguage()
  const settings = useSiteSettings()
  const [isPending, startTransition] = useTransition()
  
  // Form state
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [agreed, setAgreed] = useState(false)

  // Anti-spam: a hidden field a human never fills, and the time the form was rendered.
  const [website, setWebsite] = useState('')
  const formRenderedAtRef = useRef(0)
  useEffect(() => {
    formRenderedAtRef.current = Date.now()
  }, [])
  
  // Feedback state
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (!agreed) {
      setFeedback({ type: 'error', message: t('contactAgreementRequired') })
      return
    }

    if (!name.trim() || !email.trim() || !message.trim()) {
      setFeedback({ type: 'error', message: t('contactRequiredFields') })
      return
    }

    startTransition(async () => {
      const result = await createContactMessage({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        subject: subject.trim() || null,
        message: message.trim(),
        honeypot: website,
        formRenderedAt: formRenderedAtRef.current,
      })

      if (result.success) {
        setFeedback({
          type: 'success',
          message: t('contactSuccessMessage')
        })
        // Reset form
        setName('')
        setEmail('')
        setPhone('')
        setSubject('')
        setMessage('')
        setAgreed(false)
      } else {
        setFeedback({
          type: 'error',
          message: result.error || t('contactErrorMessage')
        })
      }
    })
  }

  return (
    <div className='flex flex-col'>
      <div className='text-center '>
        <h2 className='text-main text-center text-2xl font-Josefin'>{t('contactShort')}</h2>
        <Image src="/arrows.svg" className="m-auto " width={300} height={18} alt='arrows'/>
        <h3 className='uppercase text-2xl font-Josefin text-main font-bold '>{t('contact')}</h3>
        
        <div className='lg:flex lg:flex-row-reverse lg:text-left lg:w-[70vw] lg:justify-around lg:m-auto mt-8'>
          
          {/* Form */}
          <form onSubmit={handleSubmit} className='max-md:w-[90vw] max-md:m-auto space-y-4 lg:w-[50%]'>
            {/* Honeypot: hidden from real visitors, but bots that fill every field will trip it */}
            <label className="absolute left-[-9999px] top-auto h-0 w-0 overflow-hidden" aria-hidden="true">
              Site web
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </label>

            {feedback && (
              <p className={`rounded-xl border px-4 py-2.5 text-xs text-left ${
                feedback.type === 'success'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/40 bg-red-500/10 text-red-200'
              }`}>
                {feedback.message}
              </p>
            )}

            <div className='flex gap-3'>
              <input
                type="text"
                placeholder={t('namePlaceholder')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className='border-b bg-transparent w-[48%] p-3 text-sm text-white outline-none focus:border-main placeholder:text-white/40'
                required
              />
              <input
                type="email"
                placeholder={t('emailPlaceholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className='border-b bg-transparent w-[48%] p-3 text-sm text-white outline-none focus:border-main placeholder:text-white/40'
                required
              />
            </div>

            <div className='flex gap-3'>
              <input
                type="text"
                placeholder={t('phonePlaceholder')}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className='border-b bg-transparent w-[48%] p-3 text-sm text-white outline-none focus:border-main placeholder:text-white/40'
              />
              <input
                type="text"
                placeholder={t('subjectPlaceholder')}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className='border-b bg-transparent w-[48%] p-3 text-sm text-white outline-none focus:border-main placeholder:text-white/40'
              />
            </div>

            <div>
              <input
                type="text"
                placeholder={t('messagePlaceholder')}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className='border-b bg-transparent w-full p-3 text-sm text-white outline-none focus:border-main placeholder:text-white/40'
                required
              />
            </div>

            <div className="flex items-start gap-2 pt-2">
              <input
                type="checkbox"
                name="agreement"
                id="agreement"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className='mt-1 accent-main h-4 w-4 border-2 border-white/20'
              />
              <label htmlFor="agreement" className="text-xs text-white/60 cursor-pointer select-none">
                {t('dataAgreement')}
              </label>
            </div>

            <button type="submit" disabled={isPending} className={ctaClassName('solid', 'mt-5')}>
              {isPending ? t('sending') : t('send')}
            </button>
          </form>

          {/* Details */}
          <div className="max-md:mt-10 lg:w-[40%]">
            <h4 className='text-2xl font-bold'>{t('contactDetails')}</h4>
            
            <div className='lg:flex lg:items-center lg:gap-3 mt-4'> 
              <span className='bg-main p-4 rounded-full inline-block'>
                <FaLocationDot className='text-black'/>
              </span>
              <p className="text-white/80">{settings.contactAddress}</p>
            </div>
            
            <div className='lg:flex lg:items-center lg:gap-3 mt-4'>
              <span className='bg-main p-4 rounded-full inline-block'>
                <IoMailSharp className='text-black'/>
              </span>
              <a href={`mailto:${settings.contactEmail}`} className="text-white/80 hover:underline">{settings.contactEmail}</a>
            </div>
            
            <div className='lg:flex lg:items-center lg:gap-3 mt-4'>
              <span className='bg-main p-4 rounded-full inline-block'>
                <FaPhone className='text-black'/>
              </span>
              <a href={phoneHref(settings.contactPhone)} className="text-white/80 hover:underline">{settings.contactPhone}</a>
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}

export default ContactPage