interface BrevoContactInput {
  email: string
  fullName?: string
}

const BREVO_CONTACTS_URL = 'https://api.brevo.com/v3/contacts'

function getBrevoConfig(listSetting: 'BREVO_NEWSLETTER_LIST_ID' | 'BREVO_REVEILLON_BUYERS_LIST_ID') {
  const apiKey = process.env.BREVO_API_KEY
  const rawListId = process.env[listSetting]
  const listId = Number(rawListId)

  if (!apiKey) {
    throw new Error('BREVO_API_KEY is not configured.')
  }

  if (!rawListId || !Number.isInteger(listId) || listId <= 0) {
    throw new Error(`${listSetting} must be a positive integer.`)
  }

  return { apiKey, listId }
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase()
}

function getNameAttributes(fullName?: string) {
  const normalizedName = fullName?.trim().replace(/\s+/g, ' ')
  if (!normalizedName) return undefined

  const [firstName, ...lastNameParts] = normalizedName.split(' ')
  const attributes: Record<string, string> = { FIRSTNAME: firstName }

  if (lastNameParts.length > 0) {
    attributes.LASTNAME = lastNameParts.join(' ')
  }

  return attributes
}

export async function syncContactToBrevo({ email, fullName }: BrevoContactInput) {
  await writeContact({ email, fullName }, getBrevoConfig('BREVO_NEWSLETTER_LIST_ID'))
}

export async function syncReveillonBuyerToBrevo(email: string) {
  const buyerConfig = getBrevoConfig('BREVO_REVEILLON_BUYERS_LIST_ID')
  if (buyerConfig.listId === Number(process.env.BREVO_NEWSLETTER_LIST_ID)) {
    throw new Error('The réveillon buyers list must differ from the newsletter list.')
  }

  await writeContact({ email }, buyerConfig)
}

async function writeContact({ email, fullName }: BrevoContactInput, config: { apiKey: string; listId: number }) {
  const { apiKey, listId } = config
  const normalizedEmail = normalizeEmail(email)

  const response = await fetch(BREVO_CONTACTS_URL, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'api-key': apiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      email: normalizedEmail,
      attributes: getNameAttributes(fullName),
      listIds: [listId],
      updateEnabled: true,
    }),
    cache: 'no-store',
  })

  if (!response.ok) {
    const details = await response.text()
    throw new Error(`Brevo contact sync failed (${response.status}): ${details}`)
  }
}
