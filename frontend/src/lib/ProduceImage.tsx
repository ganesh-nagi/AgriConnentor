import { useState } from 'react'
import { useTranslation } from 'react-i18next'

const illustrations: Record<string, string> = {
  tomato: 'tomato.svg', tomatoes: 'tomato.svg',
  onion: 'onion.svg', onions: 'onion.svg',
  rice: 'rice.svg',
  chilli: 'chilli.svg', chillies: 'chilli.svg', chili: 'chilli.svg',
  maize: 'maize.svg', corn: 'maize.svg',
  mango: 'mango.svg', mangoes: 'mango.svg',
  banana: 'banana.svg', bananas: 'banana.svg',
}

export function ProduceImage({ crop, className = '' }: { crop: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  const { t } = useTranslation()
  const key = crop.trim().toLocaleLowerCase()
  const image = failed ? 'produce.svg' : illustrations[key] ?? 'produce.svg'
  const translatedCrop = t(`crop.${crop}`, { defaultValue: crop })
  return <div className={`produce-image ${className}`}>
    <img src={`/images/produce/${image}`} alt={`${translatedCrop} ${t('market.illustration')}`} loading="lazy" onError={() => setFailed(true)} />
    <span className="illustration-label">{t('market.illustration')}</span>
  </div>
}
