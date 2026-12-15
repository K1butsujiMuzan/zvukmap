import Image from 'next/image'

import styles from './CityPhoto.module.scss'

type CityPhotoInfo = {
  file: string
  alt: string
  author: string
  source: string
  shareAlike?: true
}

const photos = new Map<string, CityPhotoInfo>([
  [
    '1159150701',
    {
      file: 'yekaterinburg',
      alt: 'Городской пруд в Екатеринбурге',
      author: 'Bestalex',
      source: 'Yekaterinburg._View_of_the_City_Pond_and_new_buildings.jpg',
    },
  ],
  [
    '1159151585',
    {
      file: 'moscow',
      alt: 'Панорама Москвы',
      author: 'Mia Primavera',
      source: 'Moscow_Skyline.jpg',
    },
  ],
  [
    '1159150705',
    {
      file: 'kazan',
      alt: 'Вид на Казань из Кремля',
      author: 'Amikeco',
      source: 'City_view_of_Kazan_from_Kremlin.jpg',
    },
  ],
  [
    '1159128643',
    {
      file: 'kolomna',
      alt: 'Коломенский кремль',
      author: 'Ludvig14',
      source: 'Kolomna_Kremlin.jpg',
      shareAlike: true,
    },
  ],
  [
    '1159150739',
    {
      file: 'vladivostok',
      alt: 'Золотой мост во Владивостоке',
      author: 'Роберт Рэй',
      source: 'VladivostokGoldenHorn.jpg',
    },
  ],
  [
    '1159146371',
    {
      file: 'liverpool',
      alt: 'Набережная Ливерпуля',
      author: 'Alex Liivet',
      source: 'Liverpool_Waterfront_(50337926762).jpg',
    },
  ],
])

export function getCityPhoto(cityId: string) {
  return photos.get(cityId)
}

export function CityPhoto({
  photo,
  sizes,
  className,
  priority = false,
}: {
  photo: CityPhotoInfo
  sizes: string
  className: string
  priority?: boolean
}) {
  return (
    <figure className={`${styles.photo} ${className}`}>
      <Image
        src={`/images/cities/${photo.file}.jpg`}
        alt={photo.alt}
        fill
        sizes={sizes}
        fetchPriority={priority ? 'high' : undefined}
        loading={priority ? 'eager' : undefined}
      />
      <figcaption className={styles.credit}>
        <a href={`https://commons.wikimedia.org/wiki/File:${photo.source}`}>
          {photo.author} · Wikimedia Commons
        </a>
        <a
          href={
            photo.shareAlike
              ? 'https://creativecommons.org/licenses/by-sa/3.0/'
              : 'https://creativecommons.org/publicdomain/zero/1.0/'
          }
        >
          {photo.shareAlike ? 'CC BY-SA 3.0' : 'CC0'}
        </a>
      </figcaption>
    </figure>
  )
}
