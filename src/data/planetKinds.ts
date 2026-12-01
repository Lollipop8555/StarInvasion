/** 星球本身的类型：只决定外观气质与装饰，和阵营、生产兵种无关 */
export type PlanetKind = 'rocky' | 'gas' | 'ice' | 'barren' | 'lava'

export interface PlanetKindDef {
  id: PlanetKind
  name: string
  nameEn: string
  color: number
  css: string
}

export const PLANET_KINDS: Record<PlanetKind, PlanetKindDef> = {
  rocky: { id: 'rocky', name: '岩石星', nameEn: 'Rocky', color: 0xc9b8a6, css: '#C9B8A6' },
  gas: { id: 'gas', name: '气态星', nameEn: 'Gas Giant', color: 0xc3bdf2, css: '#C3BDF2' },
  ice: { id: 'ice', name: '冰霜星', nameEn: 'Ice', color: 0xbfe3f2, css: '#BFE3F2' },
  barren: { id: 'barren', name: '荒芜星', nameEn: 'Barren', color: 0xd6d2c8, css: '#D6D2C8' },
  lava: { id: 'lava', name: '熔岩星', nameEn: 'Lava', color: 0xffb3a1, css: '#FFB3A1' },
}

export const PLANET_KIND_LIST: readonly PlanetKind[] = ['rocky', 'gas', 'ice', 'barren', 'lava']
